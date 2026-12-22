import { test } from "node:test";
import assert from "node:assert/strict";
import { ameerHost } from "../worker/ameer.js";
import { extPublic } from "../worker/external.js";

function kv() {
  const m = new Map();
  return {
    m,
    async get(k, o) { const v = m.get(k); return v == null ? null : o?.type === "json" ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; },
  };
}
const OWNER = "owner@example.com";
const env = (extra = {}) => ({ AMEER: kv(), AMEER_OWNER_EMAILS: OWNER, ...extra });
const owner = (e, path, body, method) => {
  const u = new URL("https://ameer.albushra.app" + path);
  const init = body === undefined ? { method: method || "GET" } : { method: "POST", headers: { "x-ameer": "1", "content-type": "application/json" }, body: JSON.stringify(body) };
  return ameerHost(new Request(u, init), e, u, async () => OWNER).then((r) => r.json().then((j) => ({ status: r.status, j })));
};
const pub = (e, path, key, body) => {
  const u = new URL("https://albushra.app" + path);
  const headers = { "content-type": "application/json" };
  if (key) headers.authorization = "Bearer " + key;
  return extPublic(new Request(u, body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) }), e, u);
};
async function withFetch(fake, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const ok = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { "content-type": "application/json" } });

test("owner adds an agent; the key is shown once and only its hash is stored", async () => {
  const e = env();
  const { j } = await owner(e, "/api/ext", { op: "create", provider: "key", name: "Instinct" });
  assert.match(j.key, /^amr_[a-f0-9]{48}$/);
  assert.equal(j.agent.hash, undefined);
  assert.ok(!e.AMEER.m.get("ext:list").includes(j.key));
  const list = await owner(e, "/api/ext");
  assert.equal(list.j.agents[0].name, "Instinct");
  assert.equal(list.j.providers.openai, false);
  // it shows up as an agent with a desk
  const ag = await owner(e, "/api/agents");
  assert.ok(ag.j.agents.some((a) => a.id === j.agent.id && a.ext));
});

test("agent API: wrong key 401, right key sees only its own orders", async () => {
  const e = env();
  const { j } = await owner(e, "/api/ext", { op: "create", provider: "key", name: "Cue" });
  assert.equal((await pub(e, "/__ameer/agent/me", "amr_" + "0".repeat(48))).status, 401);
  assert.equal((await pub(e, "/__ameer/agent/me", null)).status, 401);
  const me = await (await pub(e, "/__ameer/agent/me", j.key)).json();
  assert.equal(me.agent.name, "Cue");
  // a chat message to a key-agent becomes an order for it
  await owner(e, `/api/agents/${j.agent.id}/chat`, { text: "Prepare a weekly report" });
  const os = await (await pub(e, "/__ameer/agent/orders", j.key)).json();
  assert.equal(os.orders.length, 1);
  const r = await pub(e, `/__ameer/agent/orders/${os.orders[0].id}`, j.key, { status: "done", result: "Report ready", url: "https://example.com/r" });
  assert.equal(r.status, 200);
  const all = JSON.parse(e.AMEER.m.get("orders"));
  assert.equal(all[0].status, "done");
  assert.equal(all[0].result.text, "Report ready");
  // revoking the agent revokes the key
  await owner(e, "/api/ext", { op: "delete", id: j.agent.id });
  assert.equal((await pub(e, "/__ameer/agent/me", j.key)).status, 401);
});

test("MCP: initialize, list tools, call tools (key in header or in path)", async () => {
  const e = env();
  const { j } = await owner(e, "/api/ext", { op: "create", provider: "key", name: "Muse" });
  const rpc = (body, path = "/__ameer/mcp", key = j.key) => pub(e, path, key, body).then((r) => (r.status === 202 ? null : r.json()));
  const init = await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.equal(await rpc({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
  const tools = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, "/__ameer/mcp/" + j.key, null);
  assert.deepEqual(tools.result.tools.map((x) => x.name), ["get_my_orders", "update_order", "set_status", "post_report"]);
  const st = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "set_status", arguments: { state: "working", text: "Writing the plan" } } });
  assert.equal(st.result.isError, undefined);
  const list = JSON.parse(e.AMEER.m.get("ext:list"));
  assert.equal(list[0].status.text, "Writing the plan");
  assert.equal((await pub(e, "/__ameer/mcp/amr_" + "1".repeat(48), null, { jsonrpc: "2.0", id: 1, method: "ping" })).status, 401);
});

test("ChatGPT, Gemini and Manus are called by the Worker with their own keys", async () => {
  const e = env({ OPENAI_API_KEY: "sk-o", GEMINI_API_KEY: "g-key", MANUS_API_KEY: "m-key" });
  const gpt = (await owner(e, "/api/ext", { op: "create", provider: "openai" })).j.agent;
  const gem = (await owner(e, "/api/ext", { op: "create", provider: "gemini" })).j.agent;
  const man = (await owner(e, "/api/ext", { op: "create", provider: "manus" })).j.agent;
  const seen = [];
  const fake = async (url, init) => {
    url = String(url);
    seen.push({ url, init });
    if (url.startsWith("https://api.openai.com/v1/chat/completions")) {
      assert.equal(new Headers(init.headers).get("authorization"), "Bearer sk-o");
      const b = JSON.parse(init.body);
      assert.equal(b.messages[0].role, "developer");
      return ok({ choices: [{ message: { content: "GPT answer" } }] });
    }
    if (url.includes("generativelanguage.googleapis.com")) {
      assert.match(url, /models\/gemini-[\w.-]+:generateContent\?key=g-key$/);
      const b = JSON.parse(init.body);
      assert.ok(b.systemInstruction.parts[0].text);
      assert.equal(b.contents.at(-1).role, "user");
      return ok({ candidates: [{ content: { parts: [{ text: "Gemini answer" }] } }] });
    }
    if (url === "https://api.manus.ai/v2/task.create") {
      assert.equal(new Headers(init.headers).get("x-manus-api-key"), "m-key");
      assert.ok(JSON.parse(init.body).message.content);
      return ok({ ok: true, task_id: "t1", task_url: "https://manus.im/app/t1" });
    }
    if (url.startsWith("https://api.manus.ai/v2/task.detail")) return ok({ ok: true, task: { id: "t1", status: "stopped", task_url: "https://manus.im/app/t1" } });
    if (url.startsWith("https://api.manus.ai/v2/task.listMessages")) return ok({ ok: true, messages: [{ type: "assistant_message", assistant_message: { content: "Manus result", attachments: [{ filename: "a.pdf", url: "https://files/a.pdf" }] } }] });
    throw new Error("unexpected " + url);
  };
  await withFetch(fake, async () => {
    const c1 = await owner(e, `/api/agents/${gpt.id}/chat`, { text: "مرحبا" });
    assert.equal(c1.j.reply, "GPT answer");
    const c2 = await owner(e, `/api/agents/${gem.id}/chat`, { text: "مرحبا" });
    assert.equal(c2.j.reply, "Gemini answer");
    // work orders: one to ChatGPT (answered at once), one to Manus (a task, answered later)
    const orders = [
      { id: crypto.randomUUID(), agent: "maab", title: "Write a post", details: "about the app", priority: "normal", repo: "", status: "open", at: new Date().toISOString() },
      { id: crypto.randomUUID(), agent: "maab", title: "Research competitors", details: "", priority: "normal", repo: "", status: "open", at: new Date().toISOString() },
    ];
    e.AMEER.m.set("orders", JSON.stringify(orders));
    const s1 = await owner(e, "/api/orders", { op: "send", id: orders[0].id, to: gpt.id });
    assert.equal(s1.j.orders[0].status, "done");
    assert.equal(s1.j.orders[0].result.text, "GPT answer");
    const s2 = await owner(e, "/api/orders", { op: "send", id: orders[1].id, to: man.id });
    assert.equal(s2.j.orders[1].status, "working");
    // pretend a minute passed, then the dashboard refresh picks up the Manus answer
    const st = JSON.parse(e.AMEER.m.get("orders"));
    st[1].ext.checkedAt = new Date(Date.now() - 120e3).toISOString();
    e.AMEER.m.set("orders", JSON.stringify(st));
    const ag = await owner(e, "/api/agents");
    const done = ag.j.orders.find((o) => o.id === orders[1].id);
    assert.equal(done.status, "done");
    assert.match(done.result.text, /Manus result[\s\S]*https:\/\/files\/a\.pdf/);
  });
  // no provider key ever reaches the browser
  const page = await owner(e, "/api/ext");
  assert.doesNotMatch(JSON.stringify(page.j), /sk-o|g-key|m-key/);
});

test("an agent whose provider key is missing says so", async () => {
  const e = env();
  const a = (await owner(e, "/api/ext", { op: "create", provider: "openai" })).j.agent;
  const r = await owner(e, `/api/agents/${a.id}/chat`, { text: "hi" });
  assert.equal(r.status, 503);
  assert.equal(r.j.error, "provider_not_configured");
});

test("each agent has a responsibility and work orders are assigned by it", async () => {
  const e = env({ ANTHROPIC_API_KEY: "sk-a", OPENAI_API_KEY: "sk-o" });
  const claude = (await owner(e, "/api/ext", { op: "create", provider: "key", name: "Claude" })).j;
  const gpt = (await owner(e, "/api/ext", { op: "create", provider: "openai" })).j.agent;
  const cue = (await owner(e, "/api/ext", { op: "create", provider: "key", name: "Cue" })).j.agent;
  assert.match(claude.agent.role, /الكود/);
  assert.equal(cue.role, ""); // unknown agents are not given an invented job
  const upd = await owner(e, "/api/ext", { op: "update", id: cue.id, role: "تصميم الصور" });
  assert.equal(upd.j.agent.role, "تصميم الصور");

  const order = (id, title, assignee) => ({ type: "tool_use", id, name: "create_work_order", input: { title, details: "d", priority: "normal", repo: "", assignee } });
  const sent = [];
  const msg = (stop_reason, content) => ok({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason, usage: { input_tokens: 1, output_tokens: 1 }, content });
  await withFetch(async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.anthropic\.com\//); // creating orders never calls a paid external service
    sent.push(JSON.parse(init.body));
    return sent.length === 1
      ? msg("tool_use", [order("a", "Fix login", claude.agent.id), order("b", "Write a post", gpt.id), order("c", "Bad", "x-00000000")])
      : msg("end_turn", [{ type: "text", text: "تم" }]);
  }, () => owner(e, "/api/agents/maab/chat", { text: "أصلح الدخول واكتب منشورًا" }));
  assert.match(sent[0].messages[0].content[0].text, new RegExp(`${cue.id}, Cue: تصميم الصور`));
  const results = sent[1].messages.at(-1).content;
  assert.match(results[0].content, /Assigned to Claude/);
  assert.match(results[1].content, /presses Send/);
  assert.equal(results[2].is_error, true);

  const mine = await (await pub(e, "/__ameer/agent/orders", claude.key)).json();
  assert.deepEqual(mine.orders.map((o) => o.title), ["Fix login"]);
  // Claude works for the product agent: its repository, its name, its chat
  assert.deepEqual(mine.orders[0].on_behalf_of, { id: "maab", name: "أكاديمية مآب", repo: "Maab" });
  assert.equal(mine.orders[0].repo, "Maab");
  await pub(e, `/__ameer/agent/orders/${mine.orders[0].id}`, claude.key, { status: "done", result: "Login fixed" });
  assert.match(JSON.parse(e.AMEER.m.get("log"))[0].title, /^أكاديمية مآب \(عبر Claude\): Fix login/);
  assert.match(JSON.parse(e.AMEER.m.get("agent:maab:log")).at(-1).text, /Login fixed/);
});

test("without an Anthropic key, product agents answer through the owner's Claude over MCP", async () => {
  const e = env();
  const claude = (await owner(e, "/api/ext", { op: "create", provider: "key", name: "Claude" })).j;
  const cue = (await owner(e, "/api/ext", { op: "create", provider: "key", name: "Cue" })).j;
  const rpc = (key, method, params) => pub(e, "/__ameer/mcp", key, { jsonrpc: "2.0", id: 1, method, params }).then((r) => r.json());
  const tool = (key, name, args = {}) => rpc(key, "tools/call", { name, arguments: args });
  assert.equal((await owner(e, "/api/agents")).j.configured, true);
  await owner(e, "/api/agents/bushra/rules", { text: "اللغة العربية أولًا" });
  const said = await owner(e, "/api/agents/bushra/chat", { text: "ما وضع التطبيق؟" });
  assert.equal(said.status, 200);
  assert.match(said.j.reply, /Claude/);

  const [m] = JSON.parse((await tool(claude.key, "get_my_orders")).result.content[0].text);
  assert.equal(m.kind, "message");
  assert.equal(m.on_behalf_of.repo, "mushaf");
  assert.equal(m.standing_instructions, "اللغة العربية أولًا");
  assert.deepEqual(m.conversation.map((x) => x.text), ["ما وضع التطبيق؟"]);

  assert.equal((await tool(claude.key, "create_order", { agent: "bushra", assignee: cue.agent.id, title: "صمم صورة", details: "d" })).result.isError, undefined);
  await tool(claude.key, "save_instructions", { agent: "bushra", instructions: "العربية أولًا، والأعطال قبل الميزات" });
  assert.match(JSON.parse(e.AMEER.m.get("agent:bushra:rules")).text, /الأعطال/);
  await tool(claude.key, "update_order", { id: m.id, status: "done", result: "التطبيق يعمل." });
  const chat = (await owner(e, "/api/agents/bushra/chat")).j;
  assert.equal(chat.log.at(-1).text, "التطبيق يعمل.");

  // other keys get neither the relay tools nor access to product agents
  assert.equal((await rpc(cue.key, "tools/list")).result.tools.length, 4);
  assert.ok((await tool(cue.key, "save_instructions", { agent: "bushra", instructions: "x" })).error);
});
