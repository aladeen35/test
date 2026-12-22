// External agents of the Ameer HQ: Manus, ChatGPT, Gemini and any other agent
// the owner connects with a key.
//
// Each external agent gets a desk in the 3D HQ, an entry in the Agents tab, its
// own key (only a SHA-256 hash is stored; the owner sees the key once) and
// work orders addressed to it. Three ways in:
//   1. Agent API   https://albushra.app/__ameer/agent/...   Authorization: Bearer <key>
//   2. MCP server  https://albushra.app/__ameer/mcp          (Bearer <key>, or the key in the
//                  path /__ameer/mcp/<key> for apps that cannot send headers)
//   3. The HQ calls the provider: ChatGPT (OPENAI_API_KEY), Gemini (GEMINI_API_KEY),
//      Manus (MANUS_API_KEY). Provider keys are Worker secrets, never in KV or the page.
// A key reaches only its own profile, its own orders and the activity log; nothing
// else of the dashboard.
//
// KV (AMEER):  ext:list           [{id, name, provider, model, color, kind, hash, ...}]
//              ext:tok:<sha256>   agent id
//              orders             shared with worker/agents.js (assignee = agent id)

import { DESKS } from "../hq/desks.js";
import { PROVIDERS, providerReady, chatOnce, manusCreate, manusGet } from "./providers.js";

const MAX_EXT = 24;
const ID_RE = /^x-[a-f0-9]{8}$/;
const COLORS = ["#10A37F", "#4285F4", "#E8590C", "#7048E8", "#0CA678", "#D6336C", "#1098AD", "#F59F00"];

/* ---------- registry ---------- */
export async function extList(env) {
  return (await env.AMEER.get("ext:list", { type: "json" })) || [];
}
async function saveList(env, list) {
  await env.AMEER.put("ext:list", JSON.stringify(list));
}
export function publicAgent(a) {
  const { hash, ...rest } = a;
  return { ...rest, role: roleOf(a) };
}
// What each agent is responsible for. Work orders are routed by this text. The
// owner can change it in the Agents tab; agents we know start with a default,
// others have none (and get nothing automatically) until the owner writes one.
const ROLES = {
  claude: "الكود: إضافة الميزات وإصلاح الأعطال والفحص في مستودعات المنتجات، على فرع مستقل، بلا دمج أو نشر إلا بموافقة المالك.",
  manus: "البحث والدراسات: المنافسون والأسواق وجمع المعلومات من الإنترنت، وتسليم تقارير وملفات بمصادرها.",
  openai: "الكتابة والتسويق: المنشورات والإعلانات ونصوص الصفحات ووصف التطبيقات في المتاجر.",
  gemini: "المراجعة والترجمة: تدقيق النصوص والترجمة بين العربية والإنجليزية وتلخيص المحتوى الطويل.",
};
export function roleOf(a) {
  if (typeof a.role === "string") return a.role;
  if (a.provider === "key") return /^claude( code)?$/i.test(a.name) ? ROLES.claude : "";
  return ROLES[a.provider] || "";
}
async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newKey() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return "amr_" + [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function byKey(env, key) {
  if (!/^amr_[a-f0-9]{48}$/.test(key || "")) return null;
  const h = await sha(key);
  const id = await env.AMEER.get("ext:tok:" + h);
  if (!id) return null;
  const list = await extList(env);
  const a = list.find((x) => x.id === id);
  return a && a.hash === h ? a : null;
}

// Owner-only (behind the Access + email lock in worker/ameer.js)
export async function extOwnerApi(request, env, p, json) {
  if (p !== "/api/ext") return null;
  const list = await extList(env);
  if (request.method === "GET") {
    return json({
      ok: true,
      agents: list.map(publicAgent),
      providers: Object.fromEntries(Object.keys(PROVIDERS).map((k) => [k, providerReady(env, k)])),
      endpoints: { api: "https://albushra.app/__ameer/agent", mcp: "https://albushra.app/__ameer/mcp" },
    });
  }
  if (request.method !== "POST") return json({ ok: false, error: "method" }, 405);
  const body = await readJson(request);
  if (!body) return json({ ok: false, error: "bad json" }, 400);
  const now = new Date().toISOString();

  if (body.op === "create") {
    if (list.length >= MAX_EXT) return json({ ok: false, error: "too many" }, 400);
    const provider = PROVIDERS[body.provider] ? body.provider : "key";
    const name = clip(body.name, 40).trim() || PROVIDERS[provider]?.label || "Agent";
    const id = "x-" + [...crypto.getRandomValues(new Uint8Array(4))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const key = newKey();
    const hash = await sha(key);
    const a = {
      id, name, provider,
      model: clip(body.model, 80).trim() || PROVIDERS[provider]?.model || "",
      color: /^#[0-9a-fA-F]{6}$/.test(body.color || "") ? body.color : COLORS[list.length % COLORS.length],
      kind: body.kind === "woman" ? "woman" : "man",
      hash, createdAt: now, lastSeen: null, status: null,
    };
    if (clip(body.role, 400).trim()) a.role = clip(body.role, 400).trim();
    await Promise.all([saveList(env, [...list, a]), env.AMEER.put("ext:tok:" + hash, id)]);
    return json({ ok: true, agent: publicAgent(a), key });
  }
  const i = list.findIndex((x) => x.id === body.id);
  if (i < 0) return json({ ok: false, error: "unknown agent" }, 404);
  const a = list[i];
  if (body.op === "rotate") {
    const key = newKey();
    const hash = await sha(key);
    await env.AMEER.delete("ext:tok:" + a.hash);
    list[i] = { ...a, hash };
    await Promise.all([saveList(env, list), env.AMEER.put("ext:tok:" + hash, a.id)]);
    return json({ ok: true, agent: publicAgent(list[i]), key });
  }
  if (body.op === "update") {
    list[i] = {
      ...a,
      name: clip(body.name, 40).trim() || a.name,
      model: body.model == null ? a.model : clip(body.model, 80).trim(),
      color: /^#[0-9a-fA-F]{6}$/.test(body.color || "") ? body.color : a.color,
      kind: body.kind === "woman" || body.kind === "man" ? body.kind : a.kind,
    };
    if (typeof body.role === "string") list[i].role = clip(body.role, 400).trim();
    await saveList(env, list);
    return json({ ok: true, agent: publicAgent(list[i]) });
  }
  if (body.op === "delete") {
    list.splice(i, 1);
    await Promise.all([saveList(env, list), env.AMEER.delete("ext:tok:" + a.hash), env.AMEER.delete(`agent:${a.id}:log`), env.AMEER.delete(`agent:${a.id}:api`)]);
    return json({ ok: true });
  }
  return json({ ok: false, error: "bad op" }, 400);
}

/* ---------- work orders sent to an external agent ---------- */
// Called from POST /api/orders {op: "send", id, to}. Returns the updated orders.
export async function sendOrder(env, orderId, to) {
  const [orders, list] = await Promise.all([env.AMEER.get("orders", { type: "json" }), extList(env)]);
  const all = orders || [];
  const o = all.find((x) => x.id === orderId);
  const a = list.find((x) => x.id === to);
  if (!o || !a) return { error: "not found" };
  const now = new Date().toISOString();
  o.assignee = a.id;
  o.sentAt = now;
  if (a.provider === "key") {
    o.status = "open"; // the agent pulls it through the API / MCP
  } else if (!providerReady(env, a.provider)) {
    return { error: "provider_not_configured" };
  } else if (a.provider === "manus") {
    const t = await manusCreate(env, orderPrompt(o));
    o.status = "working";
    o.ext = { task: t.id, url: t.url, checkedAt: now };
  } else {
    const text = await chatOnce(env, a, ORDER_SYSTEM + (roleOf(a) ? `\n\nYour responsibility: ${roleOf(a)}` : ""), [{ role: "user", text: orderPrompt(o) }]);
    o.status = "done";
    o.result = { text: clip(text, 20000), at: new Date().toISOString(), by: a.id };
  }
  await env.AMEER.put("orders", JSON.stringify(all));
  await addLog(env, { title: `${a.name}: ${o.title}`, source: "ext:" + a.id, status: o.status === "done" ? "done" : "working" });
  return { orders: all };
}
const ORDER_SYSTEM =
  "You receive a work order from the private dashboard of Albushra Technology. Do the work you can do yourself and answer with the result, in the language of the order. If the order needs access you don't have (code, deployments, accounts), say exactly what is needed and give a concrete plan instead. Never ask for or reveal secrets.";
function orderPrompt(o) {
  return `${o.title}\n\n${o.details || ""}${o.repo ? `\n\nRepository: aladeen35/${o.repo}` : ""}`;
}
// Refresh Manus tasks that are still running (at most every minute each).
export async function refreshOrders(env, orders) {
  if (!providerReady(env, "manus")) return orders;
  const now = Date.now();
  let changed = false;
  const due = orders.filter((o) => o.status === "working" && o.ext?.task && now - new Date(o.ext.checkedAt || 0).getTime() > 60e3).slice(0, 3);
  for (const o of due) {
    try {
      const t = await manusGet(env, o.ext.task);
      o.ext.checkedAt = new Date().toISOString();
      changed = true;
      if (t.done) {
        o.status = t.failed ? "open" : "done";
        o.result = { text: clip(t.text, 20000), at: new Date().toISOString(), by: o.assignee, url: t.url || o.ext.url, failed: !!t.failed };
      }
    } catch (e) {
      /* try again on the next refresh */
    }
  }
  if (changed) await env.AMEER.put("orders", JSON.stringify(orders));
  return orders;
}

/* ---------- the Agent API and the MCP server (public host, key-protected) ---------- */
export async function extPublic(request, env, url) {
  if (!env.AMEER) return pj({ ok: false, error: "not configured" }, 503);
  const p = url.pathname;
  let key = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const mcpPath = /^\/__ameer\/mcp(?:\/(amr_[a-f0-9]{48}))?\/?$/.exec(p);
  if (mcpPath && mcpPath[1]) key = mcpPath[1];
  const me = await byKey(env, key);
  if (!me) return pj({ ok: false, error: "unauthorized" }, 401, mcpPath ? { "www-authenticate": 'Bearer realm="ameer"' } : {});
  await touch(env, me.id);
  if (mcpPath) return mcp(request, env, me);

  const r = p.replace(/^\/__ameer\/agent\/?/, "");
  if (r === "me" && request.method === "GET") return pj({ ok: true, agent: publicAgent(me) });
  if (r === "orders" && request.method === "GET") return pj({ ok: true, orders: await myOrders(env, me) });
  const om = /^orders\/([0-9a-f-]{36})$/.exec(r);
  if (om && request.method === "POST") {
    const res = await updateOrder(env, me, om[1], await readJson(request));
    return pj(res, res.ok ? 200 : 400);
  }
  if (r === "status" && request.method === "POST") {
    const b = (await readJson(request)) || {};
    return pj(await setStatus(env, me, b.state, b.text));
  }
  if (r === "report" && request.method === "POST") {
    const b = (await readJson(request)) || {};
    if (!clip(b.title, 200).trim()) return pj({ ok: false, error: "title required" }, 400);
    await addLog(env, { title: `${me.name}: ${clip(b.title, 200)}`, detail: clip(b.detail, 2000), url: b.url, source: "ext:" + me.id, status: "done" });
    return pj({ ok: true });
  }
  return pj({ ok: false, error: "not found" }, 404);
}

// The product agent an order comes from: Claude works on that product in its name.
const productAgent = (o) => DESKS.find((d) => d && d.id === o.agent) || null;
// Without ANTHROPIC_API_KEY the product agents speak through the owner's own
// Claude, connected over MCP: their messages wait for it as orders of kind
// "message" and its answers land in their chats. Only this agent gets the extra
// tools (RELAY_TOOLS); every other key keeps seeing nothing but its own orders.
export const isRelay = (a) => a.provider === "key" && /^claude( code)?$/i.test(a.name);
export async function relayMessage(env, dep, said, lang) {
  const relay = (await extList(env)).find(isRelay);
  if (!relay) return null;
  const now = new Date().toISOString();
  const k = `agent:${dep.id}:log`;
  const [orders, log] = await Promise.all([env.AMEER.get("orders", { type: "json" }), env.AMEER.get(k, { type: "json" })]);
  const o = { id: crypto.randomUUID(), kind: "message", agent: dep.id, assignee: relay.id, title: clip(said.split("\n")[0], 120), details: said, priority: "normal", repo: dep.repo || "", status: "open", at: now, sentAt: now };
  const reply = lang === "en" ? "Got it. I answer here through Claude the next time it checks the dashboard (every two hours)." : "وصلت رسالتك. سأرد هنا عبر Claude عند فحصه القادم للوحة (كل ساعتين).";
  const shown = [...(log || []), { role: "me", text: said, at: now }, { role: "agent", text: reply, at: now, auto: true }].slice(-120);
  await Promise.all([env.AMEER.put("orders", JSON.stringify([o, ...(orders || [])].slice(0, 200))), env.AMEER.put(k, JSON.stringify(shown))]);
  return { reply, log: shown };
}
const doerName = (me, o) => { const d = productAgent(o); return d && !d.ai ? `${d.name.ar} (عبر ${me.name})` : me.name; };
async function myOrders(env, me) {
  const orders = (await env.AMEER.get("orders", { type: "json" })) || [];
  const mine = orders.filter((o) => o.assignee === me.id && o.status !== "done");
  return Promise.all(mine.map(async (o) => {
      const d = productAgent(o);
      let chat = {};
      if (o.kind === "message" && d && isRelay(me)) {
        const [rules, log] = await Promise.all([env.AMEER.get(`agent:${d.id}:rules`, { type: "json" }), env.AMEER.get(`agent:${d.id}:log`, { type: "json" })]);
        chat = { standing_instructions: rules?.text || "", conversation: (log || []).filter((m) => !m.auto).slice(-12).map((m) => ({ from: m.role === "me" ? "owner" : "agent", text: clip(m.text, 1500), at: m.at })) };
      }
      return { kind: o.kind || "work", ...chat, id: o.id, title: o.title, details: o.details, priority: o.priority, on_behalf_of: d ? { id: d.id, name: d.name.ar, repo: d.repo || "" } : null, repo: o.repo || d?.repo || "", status: o.status, at: o.sentAt || o.at };
    }));
}
async function updateOrder(env, me, id, b) {
  if (!b || !["working", "done"].includes(b.status)) return { ok: false, error: "status must be working or done" };
  const orders = (await env.AMEER.get("orders", { type: "json" })) || [];
  const o = orders.find((x) => x.id === id && x.assignee === me.id);
  if (!o) return { ok: false, error: "not your order" };
  o.status = b.status;
  if (b.result || b.url) o.result = { text: clip(b.result, 20000), url: /^https:\/\//.test(b.url || "") ? clip(b.url, 500) : "", at: new Date().toISOString(), by: me.id };
  await env.AMEER.put("orders", JSON.stringify(orders));
  await addLog(env, { title: `${doerName(me, o)}: ${o.title}`, source: "ext:" + me.id, status: b.status === "done" ? "done" : "working", url: o.result?.url });
  // the product agent tells the owner in its own chat
  if (b.status === "done" && productAgent(o)) {
    const k = `agent:${o.agent}:log`;
    const log = (await env.AMEER.get(k, { type: "json" })) || [];
    log.push({ role: "agent", at: new Date().toISOString(), text: o.kind === "message" ? [clip(o.result?.text, 8000) || "تم.", o.result?.url].filter(Boolean).join("\n") : `أُنجز «${o.title}» عبر ${me.name}.\n${clip(o.result?.text, 1500)}${o.result?.url ? "\n" + o.result.url : ""}`.trim() });
    await env.AMEER.put(k, JSON.stringify(log.slice(-120)));
  }
  return { ok: true };
}
async function setStatus(env, me, state, text) {
  const list = await extList(env);
  const a = list.find((x) => x.id === me.id);
  if (!a) return { ok: false };
  a.status = { state: ["working", "idle", "blocked"].includes(state) ? state : "working", text: clip(text, 200), at: new Date().toISOString() };
  await saveList(env, list);
  return { ok: true };
}
async function touch(env, id) {
  const list = await extList(env);
  const a = list.find((x) => x.id === id);
  if (!a || (a.lastSeen && Date.now() - new Date(a.lastSeen).getTime() < 5 * 60e3)) return;
  a.lastSeen = new Date().toISOString();
  await saveList(env, list);
}
async function addLog(env, d) {
  const log = (await env.AMEER.get("log", { type: "json" })) || [];
  log.unshift({
    id: crypto.randomUUID(), at: new Date().toISOString(), title: clip(d.title, 200), detail: clip(d.detail, 2000), repo: "",
    url: /^https:\/\//.test(d.url || "") ? clip(d.url, 500) : "", source: clip(d.source, 30), status: d.status || "info",
  });
  await env.AMEER.put("log", JSON.stringify(log.slice(0, 200)));
}

/* ---------- MCP (Streamable HTTP, JSON responses, stateless) ---------- */
const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const MCP_TOOLS = [
  { name: "get_my_orders", description: "List the open work orders the owner of Albushra Technology assigned to you. on_behalf_of is the product agent you work for on that order; do the work in its repository and in its name.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  {
    name: "update_order",
    description: "Mark one of your work orders as working or done, with the result (text and an optional https link).",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, status: { type: "string", enum: ["working", "done"] }, result: { type: "string" }, url: { type: "string" } },
      required: ["id", "status"], additionalProperties: false,
    },
  },
  {
    name: "set_status",
    description: "Show what you are doing now on your desk in the owner's 3D office.",
    inputSchema: { type: "object", properties: { state: { type: "string", enum: ["working", "idle", "blocked"] }, text: { type: "string" } }, required: ["state", "text"], additionalProperties: false },
  },
  {
    name: "post_report",
    description: "Add a short entry to the owner's activity log (something you finished or found).",
    inputSchema: { type: "object", properties: { title: { type: "string" }, detail: { type: "string" }, url: { type: "string" } }, required: ["title"], additionalProperties: false },
  },
];
const RELAY_TOOLS = [
  { name: "list_team", description: "Product agents you speak for (id, name, repository) and the agents who can carry out orders (id, name, responsibility).", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  {
    name: "create_order",
    description: "Queue a work order in a product agent's name for the agent whose responsibility fits. Orders for paid services wait until the owner presses Send.",
    inputSchema: {
      type: "object",
      properties: { agent: { type: "string", description: "product agent id" }, assignee: { type: "string", description: "id (x-...) of who does it" }, title: { type: "string" }, details: { type: "string" } },
      required: ["agent", "assignee", "title", "details"], additionalProperties: false,
    },
  },
  {
    name: "answer_meeting",
    description: "Answer a meeting question (order kind \"meeting\") in the name of the product agents, one answer each from that department's point of view. Agents with nothing useful to add can be left out; the order closes by itself.",
    inputSchema: {
      type: "object",
      properties: { order: { type: "string", description: "id of the meeting order" }, answers: { type: "array", items: { type: "object", properties: { agent: { type: "string" }, text: { type: "string" } }, required: ["agent", "text"], additionalProperties: false } } },
      required: ["order", "answers"], additionalProperties: false,
    },
  },
  {
    name: "save_instructions",
    description: "Replace a product agent's standing instructions when the owner gives it a lasting rule. Pass the complete new text, merged with the current one.",
    inputSchema: { type: "object", properties: { agent: { type: "string" }, instructions: { type: "string" } }, required: ["agent", "instructions"], additionalProperties: false },
  },
];
async function relayTool(env, name, args) {
  const team = await extList(env);
  if (name === "list_team") {
    return { ok: true, data: { product_agents: DESKS.filter(Boolean).map((d) => ({ id: d.id, name: d.name.ar, repo: d.repo || "" })), workers: team.map((a) => ({ id: a.id, name: a.name, responsibility: roleOf(a) })) } };
  }
  if (name === "answer_meeting") {
    const [orders, meetings] = await Promise.all([env.AMEER.get("orders", { type: "json" }), env.AMEER.get("meetings", { type: "json" })]);
    const o = (orders || []).find((x) => x.id === args.order && x.kind === "meeting"), m = o && (meetings || []).find((x) => x.id === o.meeting);
    const good = m && Array.isArray(args.answers) ? args.answers.filter((a) => a && m.agents.includes(a.agent) && clip(a.text, 1500).trim()) : [];
    if (!good.length) return { ok: false, error: "unknown meeting order, or no valid answers" };
    const at = new Date().toISOString();
    good.forEach((a) => (m.answers[a.agent] = { text: clip(a.text, 1500).trim(), at }));
    m.agents = m.agents.filter((a) => m.answers[a]);
    o.status = "done"; o.result = { text: "", at, by: o.assignee };
    await Promise.all([env.AMEER.put("orders", JSON.stringify(orders)), env.AMEER.put("meetings", JSON.stringify(meetings))]);
    return { ok: true, data: `${good.length} answers shown in the meeting room.` };
  }
  const d = DESKS.find((x) => x && x.id === args.agent);
  if (!d) return { ok: false, error: "unknown product agent" };
  if (name === "save_instructions") {
    const text = clip(args.instructions, 4000).trim();
    if (!text) return { ok: false, error: "instructions are empty; the owner clears them in the dashboard" };
    await env.AMEER.put(`agent:${d.id}:rules`, JSON.stringify({ text, at: new Date().toISOString() }));
    return { ok: true, data: "Saved." };
  }
  const to = team.find((a) => a.id === args.assignee);
  const title = clip(args.title, 200).trim();
  if (!to || !title) return { ok: false, error: "unknown assignee or empty title" };
  const orders = (await env.AMEER.get("orders", { type: "json" })) || [];
  const o = { id: crypto.randomUUID(), agent: d.id, assignee: to.id, title, details: clip(args.details, 6000), priority: "normal", repo: d.repo || "", status: "open", at: new Date().toISOString() };
  await env.AMEER.put("orders", JSON.stringify([o, ...orders].slice(0, 200)));
  return { ok: true, data: to.provider === "key" ? `Queued for ${to.name}.` : `Prepared for ${to.name}; it starts when the owner presses Send.` };
}
async function mcp(request, env, me) {
  if (request.method === "GET") return new Response("SSE stream not offered; POST JSON-RPC", { status: 405, headers: { allow: "POST" } });
  if (request.method === "DELETE") return new Response(null, { status: 204 });
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const msg = await readJson(request);
  if (!msg) return rpcErr(null, -32700, "Parse error");
  if (Array.isArray(msg)) {
    const out = (await Promise.all(msg.map((m) => handleRpc(env, me, m)))).filter(Boolean);
    return out.length ? pj(out) : new Response(null, { status: 202 });
  }
  const res = await handleRpc(env, me, msg);
  return res ? pj(res) : new Response(null, { status: 202 });
}
async function handleRpc(env, me, m) {
  if (!m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return m && m.id != null ? rpcObj(m.id, null, { code: -32600, message: "Invalid Request" }) : null;
  if (m.id == null) return null; // notification (e.g. notifications/initialized)
  const ok = (result) => rpcObj(m.id, result);
  switch (m.method) {
    case "initialize": {
      const want = m.params?.protocolVersion;
      return ok({
        protocolVersion: MCP_VERSIONS.includes(want) ? want : MCP_VERSIONS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "ameer-hq", title: "Albushra HQ", version: "1.0.0" },
        instructions: `You are connected to the private office of Albushra Technology as the agent "${me.name}".${roleOf(me) ? ` Your responsibility: ${roleOf(me)}` : ""} Check get_my_orders, do the work, report with update_order, and keep set_status current. Never ask for or share secrets.`,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: isRelay(me) ? [...MCP_TOOLS, ...RELAY_TOOLS] : MCP_TOOLS });
    case "tools/call": {
      const name = m.params?.name, args = m.params?.arguments || {};
      const text = (o) => ok({ content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o, null, 2) }] });
      const fail = (s) => ok({ content: [{ type: "text", text: s }], isError: true });
      if (isRelay(me) && RELAY_TOOLS.some((x) => x.name === name)) { const r = await relayTool(env, name, args); return r.ok ? text(r.data) : fail(r.error); }
      if (name === "get_my_orders") return text(await myOrders(env, me));
      if (name === "update_order") { const r = await updateOrder(env, me, String(args.id || ""), args); return r.ok ? text("Updated.") : fail(r.error); }
      if (name === "set_status") { await setStatus(env, me, args.state, args.text); return text("Status shown on your desk."); }
      if (name === "post_report") {
        if (!clip(args.title, 200).trim()) return fail("title required");
        await addLog(env, { title: `${me.name}: ${clip(args.title, 200)}`, detail: clip(args.detail, 2000), url: args.url, source: "ext:" + me.id, status: "done" });
        return text("Added to the activity log.");
      }
      return rpcObj(m.id, null, { code: -32602, message: "Unknown tool: " + name });
    }
    default:
      return rpcObj(m.id, null, { code: -32601, message: "Method not found" });
  }
}
function rpcObj(id, result, error) {
  return error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result };
}
function rpcErr(id, code, message) {
  return pj(rpcObj(id, null, { code, message }), 400);
}

/* ---------- helpers ---------- */
async function readJson(request) {
  try {
    return await request.json();
  } catch (e) {
    return null;
  }
}
function clip(s, n) {
  return s == null ? "" : String(s).slice(0, n);
}
function pj(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", ...extra },
  });
}

/* ---------- chatting with an external agent from its desk / the Agents tab ---------- */
export function extAsAgent(a) {
  return { id: a.id, name: { ar: a.name, en: a.name }, color: a.color, kind: a.kind, repo: null, app: null, ai: false, ext: true, provider: a.provider, model: a.model, status: a.status, lastSeen: a.lastSeen, role: roleOf(a) };
}
const EXT_SYSTEM = (a, rules) =>
  `You are "${a.name}", an AI agent working for Ameer, the owner of Albushra Technology (Sudan and the Gulf; Arabic first). He talks to you from his private dashboard, usually from an Android phone. Reply in the language of his message, short and concrete, in plain sentences that read well on a phone. Do the work you can do yourself in your answer. You cannot change code, deploy, spend money or reach his accounts from here; say what is needed instead. Never ask for or reveal secrets.` +
  (roleOf(a) ? `\n\nYour responsibility: ${roleOf(a)}` : "") +
  (rules ? `\n\nHis standing instructions for you:\n${rules}` : "");

export async function extAgentRoute(request, env, id, action, json) {
  const list = await extList(env);
  const a = list.find((x) => x.id === id);
  if (!a) return json({ ok: false, error: "unknown agent" }, 404);
  const K = (s) => `agent:${a.id}:${s}`;
  const now = new Date().toISOString();
  const ready = providerReady(env, a.provider);

  if (action === "reset" && request.method === "POST") {
    await env.AMEER.delete(K("log"));
    return json({ ok: true, log: [] });
  }
  if (action === "rules" && request.method === "POST") {
    const text = clip((await readJson(request))?.text, 4000).trim();
    if (text) await env.AMEER.put(K("rules"), JSON.stringify({ text, at: now }));
    else await env.AMEER.delete(K("rules"));
    return json({ ok: true, rules: text });
  }
  const [log0, rules] = await Promise.all([env.AMEER.get(K("log"), { type: "json" }), env.AMEER.get(K("rules"), { type: "json" })]);
  let log = log0 || [];

  if (action === "chat" && request.method === "GET") {
    // bring in the answers of Manus tasks started from this chat
    if (a.provider === "manus" && ready) {
      let changed = false;
      for (const m of log.filter((x) => x.task && x.pending).slice(-3)) {
        try {
          const t = await manusGet(env, m.task);
          if (t.done) { m.pending = false; log.push({ role: "agent", text: clip(t.text, 8000) || "…", at: new Date().toISOString(), url: t.url }); changed = true; }
        } catch (e) { /* next time */ }
      }
      if (changed) await env.AMEER.put(K("log"), JSON.stringify(log.slice(-120)));
    }
    return json({ ok: true, configured: ready, agent: extAsAgent(a), rules: rules?.text || "", log });
  }

  if (action === "chat" && request.method === "POST") {
    const body = await readJson(request);
    const said = clip(body?.text, 4000).trim();
    if (!said) return json({ ok: false, error: "empty" }, 400);
    if (!ready) return json({ ok: false, error: "provider_not_configured" }, 503);
    log.push({ role: "me", text: said, at: now });
    let reply = "", actions = [];
    try {
      if (a.provider === "manus") {
        const t = await manusCreate(env, (rules?.text ? `Standing instructions: ${rules.text}\n\n` : "") + said, a.model);
        reply = (body.lang === "en" ? "Started a Manus task. Its answer will appear here when it is done: " : "بدأت مهمة في Manus، وسيظهر ردّها هنا حين تنتهي: ") + t.url;
        log.push({ role: "agent", text: reply, at: new Date().toISOString(), task: t.id, pending: true, url: t.url });
      } else if (a.provider === "key") {
        // the agent connects itself: the message becomes a work order it will pick up
        const orders = (await env.AMEER.get("orders", { type: "json" })) || [];
        const o = { id: crypto.randomUUID(), agent: a.id, assignee: a.id, title: clip(said.split("\n")[0], 120), details: said, priority: "normal", repo: "", status: "open", at: now, sentAt: now };
        await env.AMEER.put("orders", JSON.stringify([o, ...orders].slice(0, 200)));
        actions.push({ type: "order", id: o.id, title: o.title });
        reply = body.lang === "en" ? "Queued as a work order; the agent picks it up the next time it connects." : "سلّمتها كأمر عمل، وسيستلمه الوكيل عند اتصاله القادم.";
        log.push({ role: "agent", text: reply, at: new Date().toISOString(), actions });
      } else {
        const hist = log.filter((m) => m.role === "me" || (m.role === "agent" && !m.err)).slice(-20);
        while (hist.length && hist[0].role !== "me") hist.shift();
        reply = (await chatOnce(env, a, EXT_SYSTEM(a, rules?.text), hist)).trim() || "…";
        log.push({ role: "agent", text: clip(reply, 8000), at: new Date().toISOString() });
      }
    } catch (e) {
      return json({ ok: false, error: e.status === 401 || e.status === 403 ? "bad_key" : e.status === 429 ? "rate_limited" : e.status === 402 ? "billing" : e.name === "AbortError" ? "timeout" : "api_error" }, 502);
    }
    log = log.slice(-120);
    await env.AMEER.put(K("log"), JSON.stringify(log));
    return json({ ok: true, reply, actions, log });
  }
  return json({ ok: false, error: "not found" }, 404);
}
