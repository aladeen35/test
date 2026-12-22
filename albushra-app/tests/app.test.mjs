import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ameerHost, ameerApp, HUB } from "../worker/ameer.js";
import { APP_SUB } from "../worker/appauth.js";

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
const env = () => ({ AMEER: kv(), AMEER_OWNER_EMAILS: OWNER, AMEER_INGEST_TOKEN: "long-enough-secret" });
const owner = async (e, path, body) => {
  const u = new URL("https://ameer.albushra.app" + path);
  const r = await ameerHost(new Request(u, body ? { method: "POST", headers: { "x-ameer": "1" }, body: JSON.stringify(body) } : {}), e, u, async () => OWNER);
  return r.json();
};
const app = (e, path, { body, cookie } = {}) => {
  const u = new URL("https://hq.albushra.app" + path), headers = cookie ? { cookie } : {};
  return ameerApp(new Request(u, body ? { method: "POST", headers, body: JSON.stringify(body) } : { headers }), e, u);
};
const b64 = (b) => Buffer.from(b).toString("base64");
const int = (x) => { let v = [...x]; while (v.length > 1 && !v[0]) v.shift(); if (v[0] & 0x80) v.unshift(0); return [2, v.length, ...v]; };
async function phone() {
  const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  return {
    key: b64(await crypto.subtle.exportKey("spki", k.publicKey)),
    async sign(text) { // DER, as Android's SHA256withECDSA returns it
      const s = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.privateKey, new TextEncoder().encode(text)));
      const body = [...int(s.slice(0, 32)), ...int(s.slice(32))];
      return b64(Uint8Array.from([0x30, body.length, ...body]));
    },
  };
}
async function paired(e) {
  const p = await phone();
  const { code } = await owner(e, "/api/app", { op: "code" });
  const r = await (await app(e, "/app/pair", { body: { code, name: "S24 Ultra", key: p.key } })).json();
  return { p, code, device: r.device };
}
async function login(e, device, p) {
  const { challenge } = await (await app(e, "/app/challenge", { body: { device } })).json();
  const res = await app(e, "/app/login", { body: { challenge, sig: await p.sign(challenge) } });
  return { res, challenge, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
}

test("the app's host is reserved and serves nothing without a session", async () => {
  const reg = JSON.parse(await readFile(new URL("../registry/apps.json", import.meta.url), "utf8"));
  assert.ok(!reg.apps.some((a) => a.subdomain === APP_SUB));
  assert.equal(HUB, reg.hub.pagesOrigin);
  for (const p of ["/", "/hq.html", "/api/state", "/hq-assets/icons/maab.webp"]) assert.equal((await app(env(), p)).status, 401, p);
  assert.equal((await app(env(), "/api/state", { cookie: "__Host-amr=a.99999999999.bad" })).status, 401);
});

test("pair once, sign in with the phone's key, use the dashboard, remove the phone", async () => {
  const e = env(), { p, code, device } = await paired(e);
  assert.match(device, /^[a-f0-9]{24}$/);
  assert.ok(![...e.AMEER.m.keys()].some((k) => k.includes(code)), "the code itself is not stored");
  assert.equal((await app(e, "/app/pair", { body: { code, key: p.key } })).status, 403, "a code works once");

  const s = await login(e, device, p);
  assert.equal(s.res.status, 200);
  assert.match(s.res.headers.get("set-cookie"), /HttpOnly; SameSite=Strict/);
  const st = await app(e, "/api/state", { cookie: s.cookie });
  assert.equal(st.status, 200);
  assert.equal((await st.json()).me, OWNER);
  assert.equal((await app(e, "/app/login", { body: { challenge: s.challenge, sig: await p.sign(s.challenge) } })).status, 403, "a challenge works once");

  const { phones } = await owner(e, "/api/app");
  assert.deepEqual(Object.keys(phones[0]).sort(), ["at", "id", "name", "seen"]);
  await owner(e, "/api/app", { op: "remove", id: device });
  assert.equal((await app(e, "/api/state", { cookie: s.cookie })).status, 401, "removing the phone ends its session");
});

test("another key, a changed or old challenge, or a forged cookie do not get in", async () => {
  const e = env(), { p, device } = await paired(e), other = await phone();
  assert.equal((await login(e, device, other)).res.status, 403);
  const { challenge } = await (await app(e, "/app/challenge", { body: { device } })).json();
  const [id, , nonce, sig] = challenge.split(".");
  const forged = `${id}.${Math.floor(Date.now() / 1000) + 9999}.${nonce}.${sig}`;
  assert.equal((await app(e, "/app/login", { body: { challenge: forged, sig: await p.sign(forged) } })).status, 403);
  const { cookie } = await login(e, device, p);
  const [a, exp, m] = cookie.split(".");
  assert.equal((await app(e, "/api/state", { cookie: `${a}.${Number(exp) + 100}.${m}` })).status, 401);
  // fails closed without the owner's email
  assert.equal((await app({ ...e, AMEER_OWNER_EMAILS: "" }, "/api/state", { cookie })).status, 401);
});

test("looks: only known agents and small images; meetings are answered over MCP", async () => {
  const e = env();
  assert.equal((await owner(e, "/api/look", { id: "nobody", look: "m1" })).ok, false);
  assert.equal((await owner(e, "/api/look", { id: "maab", logo: "https://x/y.png" })).ok, false);
  const l = await owner(e, "/api/look", { id: "maab", look: "f3", skin: 2, logo: "data:image/webp;base64,AAAA" });
  assert.deepEqual(l.look.agents.maab, { look: "f3", skin: 2, logo: "data:image/webp;base64,AAAA" });
  assert.equal((await owner(e, "/api/agents")).agents.find((a) => a.id === "maab").logo, "data:image/webp;base64,AAAA");

  assert.equal((await owner(e, "/api/meetings", { question: "?" })).error, "no_relay");
  const { key } = await owner(e, "/api/ext", { op: "create", provider: "key", name: "Claude" });
  await owner(e, "/api/meetings", { question: "ما الأهم هذا الأسبوع؟" });
  const { extPublic } = await import("../worker/external.js");
  const u = new URL("https://albushra.app/__ameer/mcp");
  const tool = async (name, args = {}) => (await extPublic(new Request(u, { method: "POST", headers: { authorization: "Bearer " + key }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), e, u)).json();
  const [o] = JSON.parse((await tool("get_my_orders")).result.content[0].text);
  assert.equal(o.kind, "meeting");
  await tool("answer_meeting", { order: o.id, answers: [{ agent: "news", text: "سرعة التحديث" }, { agent: "zzz", text: "x" }] });
  const { meetings } = await owner(e, "/api/meetings");
  assert.deepEqual(meetings[0].agents, ["news"]);
  assert.equal(meetings[0].answers.news.text, "سرعة التحديث");
  assert.equal((await owner(e, "/api/agents")).orders[0].status, "done");
});

test("a task added on the board goes to the chosen agent", async () => {
  const e = env(), { agent } = await owner(e, "/api/ext", { op: "create", provider: "key", name: "Claude" });
  const { orders } = await owner(e, "/api/orders", { op: "create", agent: "bushra", to: agent.id, title: "بحث أسرع", priority: "high" });
  assert.equal(orders[0].repo, "mushaf"); assert.equal(orders[0].assignee, agent.id); assert.equal(orders[0].priority, "high");
  assert.equal((await owner(e, "/api/orders", { op: "create", agent: "zzz", title: "x" })).ok, false);
});
