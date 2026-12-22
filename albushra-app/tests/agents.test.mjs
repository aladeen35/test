import { test } from "node:test";
import assert from "node:assert/strict";
import { ameerHost } from "../worker/ameer.js";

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
const as = (email) => async () => email;
const env = (extra = {}) => ({ AMEER: kv(), AMEER_OWNER_EMAILS: OWNER, ...extra });
const call = (e, path, init, who = OWNER) => {
  const u = new URL("https://ameer.albushra.app" + path);
  return ameerHost(new Request(u, init), e, u, as(who));
};
const post = (body) => ({ method: "POST", headers: { "x-ameer": "1", "content-type": "application/json" }, body: JSON.stringify(body) });

test("agent endpoints are behind the owner lock", async () => {
  assert.equal((await call(env(), "/api/agents", undefined, null)).status, 401);
  assert.equal((await call(env(), "/api/agents/maab/chat", post({ text: "hi" }), "x@y.z")).status, 403);
});

test("lists the agents from the HQ desks and reports when chat is not configured", async () => {
  const j = await (await call(env(), "/api/agents")).json();
  assert.equal(j.ok, true);
  assert.equal(j.configured, false);
  assert.ok(j.agents.some((a) => a.id === "claude" && a.ai));
  assert.ok(j.agents.some((a) => a.id === "maab" && a.repo === "Maab"));
  const res = await call(env(), "/api/agents/maab/chat", post({ text: "hi" }));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error, "not_configured");
});

test("writes need the same-origin header; unknown agents are 404", async () => {
  assert.equal((await call(env(), "/api/agents/maab/rules", { method: "POST", body: "{}" })).status, 400);
  assert.equal((await call(env(), "/api/agents/nobody/chat")).status, 404);
  const e = env();
  const j = await (await call(e, "/api/agents/maab/rules", post({ text: "Focus on speed" }))).json();
  assert.equal(j.rules, "Focus on speed");
  const c = await (await call(e, "/api/agents/maab/chat")).json();
  assert.equal(c.rules, "Focus on speed");
});

test("a chat turn runs the tools in the Worker and keeps the key server-side", async () => {
  const e = env({ ANTHROPIC_API_KEY: "sk-test" });
  const sent = [];
  const replies = [
    {
      id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 },
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "tool_use", id: "tu_1", name: "save_standing_instructions", input: { instructions: "Report outages first." } },
        { type: "tool_use", id: "tu_2", name: "create_work_order", input: { title: "Speed up the home page", details: "Goal: LCP < 2.5 s.", priority: "high", repo: "" } },
      ],
    },
    {
      id: "msg_2", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 },
      content: [{ type: "text", text: "حفظت التعليمات وجهزت أمر العمل." }],
    },
  ];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/api\.anthropic\.com\/v1\/messages/);
    const body = JSON.parse(init.body);
    sent.push({ body, headers: new Headers(init.headers) });
    return new Response(JSON.stringify(replies[sent.length - 1]), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const res = await call(e, "/api/agents/maab/chat", post({ text: "من الآن أخبرني بالأعطال أولًا، وسرّع الصفحة الرئيسية" }));
    const j = await res.json();
    assert.equal(res.status, 200, JSON.stringify(j));
    assert.equal(j.reply, "حفظت التعليمات وجهزت أمر العمل.");
    assert.deepEqual(j.actions.map((a) => a.type), ["rules", "order"]);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(sent.length, 2);
  const first = sent[0].body;
  assert.equal(first.model, "claude-opus-5-5");
  assert.equal(first.thinking.type, "adaptive");
  const auth = sent[0].headers.get("x-api-key") || sent[0].headers.get("authorization") || "";
  assert.match(auth, /sk-test$/);
  assert.match(first.messages[0].content[0].text, /^<context>/);
  // the second request replays the first answer unchanged (thinking block included)
  assert.deepEqual(sent[1].body.messages[1].content[0], { type: "thinking", thinking: "", signature: "sig" });
  assert.equal(sent[1].body.messages[2].content.length, 2);
  assert.equal(JSON.parse(e.AMEER.m.get("agent:maab:rules")).text, "Report outages first.");
  const orders = JSON.parse(e.AMEER.m.get("orders"));
  assert.equal(orders[0].repo, "Maab");
  assert.equal(orders[0].status, "open");
  const log = JSON.parse(e.AMEER.m.get("agent:maab:log"));
  assert.deepEqual(log.map((m) => m.role), ["me", "agent"]);
  // the stored history ends on the assistant, ready for the next turn
  const hist = JSON.parse(e.AMEER.m.get("agent:maab:api"));
  assert.equal(hist[hist.length - 1].role, "assistant");

  const done = await (await call(e, "/api/orders", post({ op: "done", id: orders[0].id }))).json();
  assert.equal(done.orders[0].status, "done");
});

test("chat and work orders are part of both dashboards", async () => {
  for (const page of ["/", "/hq.html"]) {
    const html = await (await call(env(), page)).text();
    assert.match(html, /chat\.js/);
    assert.match(html, /chat\.css/);
  }
  const js = await (await call(env(), "/chat.js")).text();
  assert.doesNotMatch(js, /sk-ant|api\.anthropic\.com|x-api-key/);
});
