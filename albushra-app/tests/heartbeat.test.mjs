import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { heartbeat, JOBS } from "../worker/heartbeat.js";

const T0 = Date.parse("2026-12-22T12:00:00Z"), min = 6e4, iso = (t) => new Date(t).toISOString();
function world({ token = "ghp_x", status = 204, every = null, buildMinutes = 7 } = {}) {
  const m = new Map([["snapshot", JSON.stringify({ receivedAt: iso(T0 - 300 * min) })]]);
  const env = { AUTOMATION_GH_TOKEN: token, AMEER: { async get(k) { return JSON.parse(m.get(k) ?? "null"); }, async put(k, v) { m.set(k, v); } } };
  const w = { env, m, now: T0, news: T0 - 300 * min, sent: [] };
  w.fetch = async (url, init) => {
    url = String(url);
    if (url.includes("settings.json")) return every ? Response.json({ fetch_minutes: every }) : new Response("", { status: 404 });
    if (url.includes("meta.json")) return Response.json({ last_updated: iso(w.news) });
    assert.equal(init.headers.authorization, "Bearer ghp_x");
    assert.deepEqual(JSON.parse(init.body), { ref: "main" });
    const id = JOBS.find((j) => url === `https://api.github.com/repos/${j.repo}/actions/workflows/${j.workflow}/dispatches`).id;
    w.sent.push([id, (w.now - T0) / min]);
    if (status === 204) { if (id === "news") w.news = w.now + buildMinutes * min; else m.set("snapshot", JSON.stringify({ receivedAt: iso(w.now + min) })); }
    return new Response(status === 204 ? null : "{}", { status });
  };
  w.run = async (minutes) => {
    const real = globalThis.fetch;
    globalThis.fetch = w.fetch;
    try { let s; for (let t = 0; t <= minutes; t += 10) { w.now = T0 + t * min; s = await heartbeat(env, w.now); } return s; } finally { globalThis.fetch = real; }
  };
  w.of = (id) => w.sent.filter((x) => x[0] === id).map((x) => x[1]);
  return w;
}

test("news start every 20 minutes and the dashboard data every 30", async () => {
  const w = world(), s = await w.run(120);
  assert.deepEqual(w.of("news"), [0, 20, 40, 60, 80, 100, 120]);
  assert.deepEqual(w.of("dashboard"), [0, 30, 60, 90, 120]);
  assert.equal(s.ok, true);
});

test("the interval chosen in the news admin page is respected", async () => {
  const w = world({ every: 60 });
  await w.run(120);
  assert.deepEqual(w.of("news"), [0, 60, 120]);
});

test("without a token nothing starts; a rejected token is reported and not hammered", async () => {
  const none = world({ token: "" }), a = await none.run(60);
  assert.equal(none.sent.length, 0);
  assert.equal(a.reason, "no_token");
  const bad = world({ status: 401 }), b = await bad.run(60);
  assert.equal(b.reason, "bad_token");
  assert.deepEqual(bad.of("news"), [0, 20, 40, 60]);
  assert.doesNotMatch(bad.m.get("automation"), /ghp_/);
});

test("the workflows it starts accept a manual start, and the cron is configured", async () => {
  assert.match(await readFile(new URL("../wrangler.toml", import.meta.url), "utf8"), /crons = \["\*\/10 \* \* \* \*"\]/);
  assert.match(await readFile(new URL("../../.github/workflows/ameer.yml", import.meta.url), "utf8"), /workflow_dispatch/);
});
