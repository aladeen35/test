// Agent chat for ameer.albushra.app: the owner sits in an agent's chair (3D HQ)
// or opens the Agents tab (2D dashboard) and talks to that department's agent.
//
// Runs only behind the owner lock in worker/ameer.js. The Claude API key is the
// Worker secret ANTHROPIC_API_KEY and never reaches the browser. Without it the
// chat answers "not configured" (503) and everything else keeps working.
//
// KV (AMEER namespace):
//   agent:<id>:api    raw Messages API history (thinking blocks kept, append-only)
//   agent:<id>:log    what the page shows [{role, text, at, actions}] (max 120)
//   agent:<id>:rules  the agent's standing instructions {text, at}
//   orders            work orders the agents created (max 200, newest first)
//   notes / log       the dashboard's existing notes and activity log
//
// What an agent can do (tools run here, in the Worker):
//   save_standing_instructions  remember a new standing order from the owner
//   create_work_order           queue a concrete job for a Claude Code session
//   add_note                    add a task to the owner's notes
// Agents cannot change code or press buttons by themselves; they say so.

import Anthropic from "@anthropic-ai/sdk";
import { DESKS } from "../hq/desks.js";
import { extList, isRelay, relayMessage, roleOf, extAsAgent, extAgentRoute, sendOrder, refreshOrders } from "./external.js";
import { providerReady } from "./providers.js";

const MODEL = "claude-opus-5-5";
const AGENTS = DESKS.filter(Boolean);
const byId = Object.fromEntries(AGENTS.map((d) => [d.id, d]));
const MAX_TEXT = 4000;
const MAX_LOOPS = 6;
const KEEP_API = 60; // messages kept for the model; older turns are dropped with all thinking blocks

export function agentList() {
  return AGENTS.map((d) => ({ id: d.id, name: d.name, color: d.color, kind: d.kind, repo: d.repo || null, app: d.app || null, ai: !!d.ai, logo: d.icon ? `/hq-assets/icons/${d.icon}.webp` : null }));
}

export async function agentsApi(request, env, p, json) {
  const now = new Date().toISOString();

  if (p === "/api/agents" && request.method === "GET") {
    const ext = (await extList(env)).map(extAsAgent);
    const ids = [...AGENTS.map((d) => d.id), ...ext.map((a) => a.id)];
    const [rules, logs, orders0] = await Promise.all([
      Promise.all(ids.map((id) => env.AMEER.get(`agent:${id}:rules`, { type: "json" }))),
      Promise.all(ids.map((id) => env.AMEER.get(`agent:${id}:log`, { type: "json" }))),
      env.AMEER.get("orders", { type: "json" }),
    ]);
    const orders = await refreshOrders(env, orders0 || []);
    const on = !!env.ANTHROPIC_API_KEY || ext.some((a) => isRelay({ ...a, name: a.name.ar }));
    const looks = (await env.AMEER.get("hq:look", { type: "json" }))?.agents || {}; // logos the owner uploaded
    const agents = [...agentList(), ...ext].map((a, i) => {
      const last = (logs[i] || []).slice(-1)[0];
      return { ...a, ...(looks[a.id]?.logo ? { logo: looks[a.id].logo } : {}), ready: a.ext ? providerReady(env, a.provider) : on, rules: rules[i]?.text || "", last: last ? { role: last.role, text: last.text.slice(0, 140), at: last.at } : null };
    });
    return json({ ok: true, configured: on, agents, orders: orders || [] });
  }

  if (p === "/api/orders" && request.method === "POST") {
    const body = await readJson(request);
    if (body && body.op === "create") {
      const dep = byId[body.agent], title = clip(body.title, 200).trim(), to = (await extList(env)).find((a) => a.id === body.to);
      if (!dep || !title) return json({ ok: false, error: "title and agent required" }, 400);
      const list = [{ id: crypto.randomUUID(), agent: dep.id, title, details: clip(body.details, 6000), priority: ["low", "normal", "high"].includes(body.priority) ? body.priority : "normal", repo: dep.repo || "", status: "open", at: now, ...(to ? { assignee: to.id } : {}) }, ...((await env.AMEER.get("orders", { type: "json" })) || [])].slice(0, 200);
      await env.AMEER.put("orders", JSON.stringify(list));
      return json({ ok: true, orders: list });
    }
    if (body && body.op === "send") {
      try {
        const r = await sendOrder(env, body.id, body.to);
        return r.error ? json({ ok: false, error: r.error }, r.error === "not found" ? 404 : 503) : json({ ok: true, orders: r.orders });
      } catch (e) {
        return json({ ok: false, error: e.status === 401 || e.status === 403 ? "bad_key" : e.status === 429 ? "rate_limited" : "api_error" }, 502);
      }
    }
    if (!body || !["done", "open", "delete"].includes(body.op)) return json({ ok: false, error: "bad op" }, 400);
    let orders = (await env.AMEER.get("orders", { type: "json" })) || [];
    if (body.op === "delete") orders = orders.filter((o) => o.id !== body.id);
    else orders = orders.map((o) => (o.id === body.id ? { ...o, status: body.op } : o));
    await env.AMEER.put("orders", JSON.stringify(orders));
    return json({ ok: true, orders });
  }

  const m = /^\/api\/agents\/([a-z0-9-]{1,40})\/(chat|reset|rules)$/.exec(p);
  if (!m) return null;
  if (m[1].startsWith("x-")) return extAgentRoute(request, env, m[1], m[2], json);
  const dep = byId[m[1]];
  if (!dep) return json({ ok: false, error: "unknown agent" }, 404);
  const K = (s) => `agent:${dep.id}:${s}`;

  if (m[2] === "chat" && request.method === "GET") {
    const [log, rules] = await Promise.all([env.AMEER.get(K("log"), { type: "json" }), env.AMEER.get(K("rules"), { type: "json" })]);
    return json({ ok: true, configured: !!env.ANTHROPIC_API_KEY || (await extList(env)).some(isRelay), agent: agentList().find((a) => a.id === dep.id), rules: rules?.text || "", log: log || [] });
  }

  if (m[2] === "reset" && request.method === "POST") {
    // New conversation; the standing instructions stay.
    await Promise.all([env.AMEER.delete(K("api")), env.AMEER.delete(K("log"))]);
    return json({ ok: true, log: [] });
  }

  if (m[2] === "rules" && request.method === "POST") {
    const body = await readJson(request);
    if (!body) return json({ ok: false, error: "bad json" }, 400);
    const text = clip(body.text, MAX_TEXT).trim();
    if (text) await env.AMEER.put(K("rules"), JSON.stringify({ text, at: now }));
    else await env.AMEER.delete(K("rules"));
    return json({ ok: true, rules: text });
  }

  if (m[2] === "chat" && request.method === "POST") {
    const body = await readJson(request);
    const said = clip(body?.text, MAX_TEXT).trim();
    if (!said) return json({ ok: false, error: "empty" }, 400);
    if (!env.ANTHROPIC_API_KEY) {
      const r = await relayMessage(env, dep, said, body.lang);
      return r ? json({ ok: true, reply: r.reply, actions: [], log: r.log }) : json({ ok: false, error: "not_configured" }, 503);
    }

    const [history, log, rules, snapshot, orders, ext] = await Promise.all([
      env.AMEER.get(K("api"), { type: "json" }),
      env.AMEER.get(K("log"), { type: "json" }),
      env.AMEER.get(K("rules"), { type: "json" }),
      env.AMEER.get("snapshot", { type: "json" }),
      env.AMEER.get("orders", { type: "json" }),
      extList(env),
    ]);
    const lang = body.lang === "en" ? "en" : "ar";
    let messages = trimHistory(history || []);
    // Live data and the standing orders travel with each new owner message, so
    // the system prompt and the earlier turns never change (preserved thinking).
    messages.push({
      role: "user",
      content: [
        { type: "text", text: contextBlock(dep, snapshot, rules, orders, now, lang, ext) },
        { type: "text", text: said },
      ],
    });

    const actions = [];
    const ctx = { env, dep, now, actions, ext };
    let reply = "";
    try {
      const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: "https://api.anthropic.com", timeout: 110_000, maxRetries: 1 });
      for (let i = 0; i < MAX_LOOPS; i++) {
        const res = await client.beta.messages.create({
          model: MODEL,
          max_tokens: 16000,
          betas: ["server-side-fallback-2026-07-01", "thinking-binding-controls-2026-08-01"],
          fallbacks: "default",
          thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
          output_config: { effort: "medium" },
          cache_control: { type: "ephemeral" },
          system: systemPrompt(dep),
          tools: TOOLS,
          messages,
        });
        messages.push({ role: "assistant", content: res.content });
        const said = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
        if (said) reply = reply ? `${reply}\n\n${said}` : said;
        if (res.stop_reason === "refusal") {
          reply = reply || (lang === "en" ? "I can't help with that request." : "لا أستطيع المساعدة في هذا الطلب.");
          break;
        }
        if (res.stop_reason !== "tool_use") break;
        const results = [];
        for (const b of res.content) {
          if (b.type !== "tool_use") continue;
          results.push(await runTool(b, ctx));
        }
        messages.push({ role: "user", content: results });
        if (i === MAX_LOOPS - 1) reply = reply || (lang === "en" ? "Done." : "تم.");
      }
    } catch (e) {
      return json({ ok: false, error: apiError(e) }, 502);
    }
    // Leave the stored history valid for the next turn: every tool_use answered,
    // and the conversation ending on an assistant message.
    const last = messages[messages.length - 1];
    if (last.role === "assistant" && last.content.some((b) => b.type === "tool_use")) {
      messages.push({ role: "user", content: last.content.filter((b) => b.type === "tool_use").map((b) => ({ type: "tool_result", tool_use_id: b.id, content: "Not run.", is_error: true })) });
    }
    if (messages[messages.length - 1].role === "user") messages.push({ role: "assistant", content: [{ type: "text", text: reply || "…" }] });

    const shown = [...(log || []), { role: "me", text: said, at: now }, { role: "agent", text: reply || "…", at: new Date().toISOString(), actions }].slice(-120);
    await Promise.all([env.AMEER.put(K("api"), JSON.stringify(messages)), env.AMEER.put(K("log"), JSON.stringify(shown))]);
    return json({ ok: true, reply, actions, log: shown });
  }

  return json({ ok: false, error: "not found" }, 404);
}

/* ---------- prompt ---------- */

function systemPrompt(dep) {
  const role = dep.ai
    ? "You are Claude, the AI engineer of Albushra Technology. You see the whole company: every product, repository, site and CI pipeline."
    : `You are the agent in charge of «${dep.name.ar}» (${dep.name.en}), one product of Albushra Technology.` +
      (dep.repo ? ` Its code is the GitHub repository aladeen35/${dep.repo}.` : "") +
      (dep.app ? ` Its site is registry app "${dep.app}" under albushra.app.` : "");
  return [
    role,
    "You work for Ameer, the owner. He talks to you from his private dashboard (ameer.albushra.app), usually from an Android phone, sitting in your chair in the 3D office or in the Agents tab.",
    "Reply in the language of his message (Arabic by default), short and concrete, in plain sentences that read well on a phone. No tables.",
    "Each of his messages comes with a <context> block holding live data for your department and your current standing instructions. Use it; say plainly when data is missing or stale instead of guessing.",
    "What you can do with your tools:",
    "- save_standing_instructions: when he gives you a lasting rule, priority or way of working (\"from now on…\", \"always…\", \"your goal is…\"), save it. Merge it with the existing instructions unless he asks to replace them. Confirm in one line what you saved.",
    "- create_work_order: when he asks for real work on the product (a feature, a fix, content, a check), turn it into a clear, self-contained work order another agent can execute: goal, scope, acceptance checks. One order per distinct job. Assign it to the agent in the context whose responsibility fits the job; split a request that needs two of them into two orders; leave it unassigned when none fits. The tool result says how the order starts: pass that on to him.",
    "- add_note: for reminders or tasks that are for him personally.",
    "You cannot edit code, deploy, spend money, send messages or change settings yourself, and nothing happens outside the dashboard until he acts. Never claim otherwise.",
    "Ask one short question when a request is too vague to turn into a work order. Don't create duplicates of open orders listed in the context.",
    "Never reveal secrets, tokens or emails, and never put them in orders or notes.",
  ].join("\n");
}

function contextBlock(dep, snap, rules, orders, now, lang, ext) {
  const gh = snap?.github || {};
  const repos = gh.repos || [];
  const sites = snap?.sites || [];
  const lines = [`<context>`, `now: ${now}`, `owner language: ${lang}`, `data synced: ${snap?.receivedAt || "never"}`];
  lines.push(`standing instructions: ${rules?.text ? `\n${rules.text}` : "(none yet)"}`);
  if (dep.ai) {
    const down = sites.filter((s) => !s.ok).map((s) => s.name?.en || s.id);
    const failing = repos.filter((r) => isFailing((r.runs || [])[0])).map((r) => r.name);
    const c7 = (gh.commits || []).filter((c) => c.claude && within(c.at, 7)).length;
    lines.push(`sites: ${sites.length - down.length}/${sites.length} up${down.length ? `; down: ${down.join(", ")}` : ""}`);
    lines.push(`CI failing: ${failing.join(", ") || "none"}`);
    lines.push(`Claude commits last 7 days: ${c7}; open PRs: ${(gh.prs || []).filter((p) => p.state === "open").length}`);
    lines.push("repositories (name, last push, commits 30d):");
    repos.slice(0, 30).forEach((r) => lines.push(`- ${r.name}, ${r.pushedAt || "?"}, ${r.commits30 || 0}`));
    (gh.sessions || []).slice(0, 5).forEach((s) => lines.push(`recent session: ${s.title || s.id} (${(s.repos || []).join(", ")}) ${s.last}`));
  } else {
    const site = dep.app ? sites.find((s) => s.id === dep.app) : null;
    const repo = dep.repo ? repos.find((r) => r.name === dep.repo) : null;
    lines.push(site ? `site ${site.url}: ${site.ok ? "up" : "DOWN"} (status ${site.status}, ${site.ms} ms)` : "site: no data");
    if (repo) {
      lines.push(`repository ${repo.full}: last push ${repo.pushedAt}, commits 30d ${repo.commits30} (Claude ${repo.claudeCommits30}), open issues ${repo.openIssues}`);
      (repo.runs || []).slice(0, 3).forEach((x) => lines.push(`CI ${x.name} on ${x.branch}: ${x.status}/${x.conclusion || "-"} ${x.at}`));
      (gh.commits || []).filter((c) => c.repo === repo.name).slice(0, 6).forEach((c) => lines.push(`commit ${c.at} ${c.branch}: ${c.msg}`));
      (gh.prs || []).filter((x) => x.repo === repo.name).slice(0, 4).forEach((x) => lines.push(`PR #${x.number} ${x.merged ? "merged" : x.state}: ${x.title}`));
    } else lines.push("repository: no data");
  }
  const mine = (orders || []).filter((o) => o.agent === dep.id && o.status === "open").slice(0, 10);
  lines.push(`open work orders: ${mine.length ? "" : "none"}`);
  mine.forEach((o) => lines.push(`- [${o.id.slice(0, 8)}] ${o.title}`));
  const nameOf = (id) => (ext || []).find((a) => a.id === id)?.name || "another agent";
  (orders || []).filter((o) => o.agent === dep.id && o.status === "working").slice(0, 5).forEach((o) => lines.push(`being done now by ${nameOf(o.assignee)}: ${o.title}`));
  (orders || []).filter((o) => o.agent === dep.id && o.status === "done" && o.result).slice(0, 3).forEach((o) => lines.push(`finished by ${nameOf(o.assignee)} at ${o.result.at}: ${o.title}. Result: ${clip(o.result.text, 600)} ${o.result.url || ""}`));
  const team = (ext || []).filter(roleOf);
  lines.push(`agents who can carry out work orders (id, name, responsibility):${team.length ? "" : " none"}`);
  team.forEach((a) => lines.push(`- ${a.id}, ${a.name}: ${roleOf(a)}`));
  lines.push("</context>");
  return lines.join("\n");
}

/* ---------- tools ---------- */

const TOOLS = [
  {
    name: "save_standing_instructions",
    description:
      "Save the agent's standing instructions: lasting rules, goals and priorities the owner gives, applied to every future conversation. Pass the complete new text (merge with the current instructions from the context unless the owner asked to replace them).",
    strict: true,
    input_schema: {
      type: "object",
      properties: { instructions: { type: "string", description: "The full standing instructions, in the owner's language. Empty string clears them." } },
      required: ["instructions"],
      additionalProperties: false,
    },
  },
  {
    name: "create_work_order",
    description:
      "Queue a work order in the owner's dashboard and assign it to the agent responsible for that kind of work. Write it so it stands on its own: the agent sees only the order.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short title, in the owner's language." },
        details: { type: "string", description: "Goal, scope, steps or constraints, and acceptance checks." },
        priority: { type: "string", enum: ["low", "normal", "high"] },
        repo: { type: "string", description: "GitHub repository name the work is in (e.g. \"Maab\"); empty string for this agent's own repository." },
        assignee: { type: "string", description: "Id (x-...) of the agent from the context whose responsibility fits; empty string if none does." },
      },
      required: ["title", "details", "priority", "repo", "assignee"],
      additionalProperties: false,
    },
  },
  {
    name: "add_note",
    description: "Add a reminder or personal task to the owner's notes in the dashboard.",
    strict: true,
    input_schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
  },
];

async function runTool(block, { env, dep, now, actions, ext }) {
  const done = (content, isError = false) => ({ type: "tool_result", tool_use_id: block.id, content, ...(isError ? { is_error: true } : {}) });
  const input = block.input && typeof block.input === "object" ? block.input : {};
  try {
    if (block.name === "save_standing_instructions") {
      if (typeof input.instructions !== "string") return done("instructions must be a string", true);
      const text = clip(input.instructions, MAX_TEXT).trim();
      if (text) await env.AMEER.put(`agent:${dep.id}:rules`, JSON.stringify({ text, at: now }));
      else await env.AMEER.delete(`agent:${dep.id}:rules`);
      actions.push({ type: "rules", text });
      return done(text ? "Saved." : "Cleared.");
    }
    if (block.name === "create_work_order") {
      const title = clip(input.title, 200).trim();
      if (!title || typeof input.details !== "string") return done("title and details are required", true);
      const repo = clip(input.repo, 100).trim() || dep.repo || "";
      const to = (ext || []).find((a) => a.id === input.assignee);
      if (input.assignee && !to) return done("Unknown assignee: use an id from the context, or an empty string.", true);
      const order = {
        id: crypto.randomUUID(),
        agent: dep.id,
        title,
        details: clip(input.details, 6000),
        priority: ["low", "normal", "high"].includes(input.priority) ? input.priority : "normal",
        repo,
        status: "open",
        at: now,
        ...(to ? { assignee: to.id } : {}),
      };
      const [orders, log] = await Promise.all([env.AMEER.get("orders", { type: "json" }), env.AMEER.get("log", { type: "json" })]);
      const list = [order, ...(orders || [])].slice(0, 200);
      const entry = { id: crypto.randomUUID(), at: now, title: `${dep.name.ar}: ${title}`, detail: "", repo, url: "", source: `agent:${dep.id}`, status: "info" };
      await Promise.all([env.AMEER.put("orders", JSON.stringify(list)), env.AMEER.put("log", JSON.stringify([entry, ...(log || [])].slice(0, 200)))]);
      actions.push({ type: "order", id: order.id, title, priority: order.priority, repo });
      // Agents with their own key read their orders for free; paid services start
      // only when the owner presses Send.
      const how = !to
        ? "Not assigned: the owner picks an agent in Work orders."
        : to.provider === "key"
          ? `Assigned to ${to.name}, who picks it up the next time it connects.`
          : `Prepared for ${to.name}; it starts when the owner presses Send on it in Work orders (that service bills him).`;
      return done(`Work order ${order.id.slice(0, 8)} queued. ${how}`);
    }
    if (block.name === "add_note") {
      const text = clip(input.text, 500).trim();
      if (!text) return done("text is required", true);
      const notes = (await env.AMEER.get("notes", { type: "json" })) || [];
      notes.unshift({ id: crypto.randomUUID(), text: `${dep.name.ar}: ${text}`, at: now, done: false });
      await env.AMEER.put("notes", JSON.stringify(notes.slice(0, 100)));
      actions.push({ type: "note", text });
      return done("Note added.");
    }
    return done(`Unknown tool ${block.name}`, true);
  } catch (e) {
    return done("The dashboard could not save this right now.", true);
  }
}

/* ---------- helpers ---------- */

// Keep the history append-only while it is short. When it grows past KEEP_API,
// restart it at a plain owner message and drop every thinking block (allowed by
// the API: removing all of them keeps the rest valid).
function trimHistory(h) {
  if (!Array.isArray(h) || h.length <= KEEP_API) return Array.isArray(h) ? h : [];
  let start = h.length - Math.floor(KEEP_API / 2);
  while (start < h.length && !(h[start].role === "user" && Array.isArray(h[start].content) && h[start].content.every((b) => b.type === "text"))) start++;
  return h.slice(start).map((msg) =>
    msg.role === "assistant" && Array.isArray(msg.content)
      ? { ...msg, content: msg.content.filter((b) => b.type !== "thinking" && b.type !== "redacted_thinking") }
      : msg,
  ).map((msg) => (msg.role === "assistant" && !msg.content.length ? { ...msg, content: [{ type: "text", text: "…" }] } : msg));
}

function apiError(e) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "bad_key";
  if (e instanceof Anthropic.RateLimitError) return "rate_limited";
  if (e instanceof Anthropic.BadRequestError) return "bad_request";
  if (e instanceof Anthropic.APIConnectionTimeoutError) return "timeout";
  if (e instanceof Anthropic.APIError) return e.status === 402 ? "billing" : "api_error";
  return "api_error";
}

function isFailing(r) {
  return !!r && r.status === "completed" && ["failure", "timed_out", "startup_failure"].includes(r.conclusion);
}
function within(at, days) {
  return at && Date.now() - new Date(at).getTime() < days * 864e5;
}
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
