// The look of the HQ (characters, logos) and meetings with all agents.
// KV (AMEER): hq:look {agents: {<id>: {look, skin, glasses, logo}}, me}, meetings [max 30]
import { DESKS } from "../hq/desks.js";
import { extList, isRelay } from "./external.js";

const clip = (s, n) => (s == null ? "" : String(s).slice(0, n));

export async function officeApi(request, env, p, json) {
  if (p === "/api/look") {
    const look = (await env.AMEER.get("hq:look", { type: "json" })) || { agents: {} };
    if (request.method === "GET") return json({ ok: true, look });
    const b = await request.json().catch(() => null);
    const ids = ["me", ...DESKS.filter(Boolean).map((d) => d.id), ...(await extList(env)).map((a) => a.id)];
    if (!b || !ids.includes(b.id)) return json({ ok: false, error: "unknown agent" }, 400);
    const cur = { ...((b.id === "me" ? look.me : look.agents[b.id]) || {}) };
    if (typeof b.look === "string" && /^[mf][1-9]$/.test(b.look)) cur.look = b.look;
    if (Number.isInteger(b.skin) && b.skin >= 0 && b.skin < 4) cur.skin = b.skin;
    if (b.glasses === 0 || b.glasses === 1) cur.glasses = b.glasses;
    if (b.logo === "") delete cur.logo;
    else if (b.logo != null) {
      if (!/^data:image\/(webp|png);base64,[A-Za-z0-9+/=]+$/.test(b.logo) || b.logo.length > 120_000) return json({ ok: false, error: "bad logo" }, 400);
      cur.logo = b.logo;
    }
    if (b.id === "me") look.me = cur;
    else look.agents[b.id] = cur;
    await env.AMEER.put("hq:look", JSON.stringify(look));
    return json({ ok: true, look });
  }

  if (p === "/api/meetings") {
    const meetings = (await env.AMEER.get("meetings", { type: "json" })) || [];
    if (request.method === "GET") return json({ ok: true, meetings });
    const q = clip((await request.json().catch(() => null))?.question, 1000).trim();
    if (!q) return json({ ok: false, error: "empty" }, 400);
    const relay = (await extList(env)).find(isRelay);
    if (!relay) return json({ ok: false, error: "no_relay" }, 503);
    const at = new Date().toISOString();
    const m = { id: crypto.randomUUID(), at, question: q, agents: DESKS.filter(Boolean).map((d) => d.id), answers: {} };
    const list = [m, ...meetings].slice(0, 30);
    const orders = (await env.AMEER.get("orders", { type: "json" })) || [];
    orders.unshift({ id: crypto.randomUUID(), kind: "meeting", meeting: m.id, agent: "claude", assignee: relay.id, title: clip(q.split("\n")[0], 120), details: q, priority: "normal", repo: "", status: "open", at, sentAt: at });
    await Promise.all([env.AMEER.put("meetings", JSON.stringify(list)), env.AMEER.put("orders", JSON.stringify(orders.slice(0, 200)))]);
    return json({ ok: true, meetings: list });
  }
  return null;
}
