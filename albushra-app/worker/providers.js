// Calls to the external agents' own APIs, made by the Worker only. The keys are
// Worker secrets set from GitHub secrets by the deploy workflow:
//   OPENAI_API_KEY (ChatGPT), GEMINI_API_KEY (Gemini), MANUS_API_KEY (Manus).
// Request shapes follow the providers' current docs:
//   OpenAI  POST https://api.openai.com/v1/chat/completions      (Authorization: Bearer)
//   Gemini  POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key=
//   Manus   POST https://api.manus.ai/v2/task.create, GET task.detail / task.listMessages (x-manus-api-key)
// The model of each agent can be changed from the dashboard without a deploy.

export const PROVIDERS = {
  openai: { label: "ChatGPT", secret: "OPENAI_API_KEY", model: "gpt-6.2-sol" },
  gemini: { label: "Gemini", secret: "GEMINI_API_KEY", model: "gemini-3.8-flash" },
  manus: { label: "Manus", secret: "MANUS_API_KEY", model: "standard" }, // model = Manus agent_profile
  key: { label: "Agent", secret: null, model: "" }, // connects itself with its own key (API or MCP)
};

export function providerReady(env, p) {
  const d = PROVIDERS[p];
  return !!d && (!d.secret || !!env[d.secret]);
}

const TIMEOUT = 90_000;
async function call(url, init) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    const j = await r.json().catch(() => null);
    if (!r.ok || (j && j.ok === false)) {
      const e = new Error(`provider ${r.status}`);
      e.status = r.status;
      e.code = j?.error?.code || j?.error?.status || j?.error?.type || null;
      throw e;
    }
    return j;
  } finally {
    clearTimeout(t);
  }
}

// One chat turn. history: [{role: "user"|"agent", text}]
export async function chatOnce(env, agent, system, history) {
  if (agent.provider === "openai") {
    const j = await call("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: agent.model || PROVIDERS.openai.model,
        messages: [{ role: "developer", content: system }, ...history.map((m) => ({ role: m.role === "agent" ? "assistant" : "user", content: m.text }))],
      }),
    });
    return j?.choices?.[0]?.message?.content || "";
  }
  if (agent.provider === "gemini") {
    const model = encodeURIComponent(agent.model || PROVIDERS.gemini.model);
    const j = await call(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: history.map((m) => ({ role: m.role === "agent" ? "model" : "user", parts: [{ text: m.text }] })),
      }),
    });
    return (j?.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  }
  throw new Error("no chat for " + agent.provider);
}

const MANUS = "https://api.manus.ai/v2/";
const mh = (env) => ({ "x-manus-api-key": env.MANUS_API_KEY, "content-type": "application/json" });
// Start a Manus task. The prompt is kept under the documented ~5,000-token limit.
export async function manusCreate(env, prompt, profile) {
  const j = await call(MANUS + "task.create", {
    method: "POST",
    headers: mh(env),
    body: JSON.stringify({ message: { content: String(prompt).slice(0, 12000) }, agent_profile: profile || PROVIDERS.manus.model, share_visibility: "private" }),
  });
  return { id: j.task_id, url: j.task_url || "", title: j.task_title || "" };
}
// Status and, once stopped, the last answer (text + attachment links).
export async function manusGet(env, taskId) {
  const q = encodeURIComponent(taskId);
  const d = await call(`${MANUS}task.detail?task_id=${q}`, { headers: mh(env) });
  const st = d?.task?.status;
  const url = d?.task?.task_url || "";
  if (st === "running") return { done: false, url };
  const m = await call(`${MANUS}task.listMessages?task_id=${q}&limit=30&order=desc`, { headers: mh(env) });
  const last = (m?.messages || []).find((x) => x.type === "assistant_message");
  const files = (last?.assistant_message?.attachments || []).filter((a) => /^https:\/\//.test(a.url || "")).map((a) => `${a.filename || "file"}: ${a.url}`);
  const text = [last?.assistant_message?.content || "", ...files].filter(Boolean).join("\n");
  if (st === "waiting") return { done: true, waiting: true, url, text: text || "Manus is waiting for your answer in the task." };
  return { done: true, failed: st === "error", url, text: text || (st === "error" ? "Manus reported an error." : "") };
}
