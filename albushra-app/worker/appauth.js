// Fingerprint sign-in for the owner's Android app (android-ameer/), on its own
// host hq.albushra.app. That host is NOT behind Cloudflare Access, so this file is
// its lock:
//   1. The owner, signed in to ameer.albushra.app, creates a one-time code
//      (10 minutes, stored as a hash) and opens it in the app.
//   2. The app makes a P-256 key inside the phone's secure hardware that can only
//      sign after a strong biometric check, and registers its public key.
//   3. On every start it signs a fresh server challenge with that key and gets a
//      12-hour HttpOnly session cookie. No password or key ever leaves the phone.
// Removing the phone in the dashboard ends its session at once: the device record
// is read on every request. No owner email configured = locked, like ameer.
// KV (AMEER): app:code:<sha256>, app:dev:<id> {id, name, key, at, seen}

export const APP_SUB = "hq";
const SESSION_S = 12 * 3600, CHALLENGE_S = 120;
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unb64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const rand = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

async function mac(env, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode("ameer-app-session:" + env.AMEER_INGEST_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(text)));
}
function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const owners = (env) => String(env.AMEER_OWNER_EMAILS || "").split(/[\s,;]+/).filter(Boolean);
const ready = (env) => !!(env.AMEER && String(env.AMEER_INGEST_TOKEN || "").length >= 12 && owners(env).length);

// ---------- the app's host ----------
// Returns the owner's email for a valid session, or null.
export async function appIdentity(request, env) {
  if (!ready(env)) return null;
  const c = /(?:^|;\s*)__Host-amr=([^;]+)/.exec(request.headers.get("cookie") || "");
  if (!c) return null;
  const [id, exp, sig] = c[1].split(".");
  if (!id || !(Number(exp) > Date.now() / 1000) || !same(sig, await mac(env, `s|${id}|${exp}`))) return null;
  return (await env.AMEER.get("app:dev:" + id)) ? owners(env)[0] : null;
}

export async function appPublic(request, env, p) {
  if (!ready(env)) return j({ ok: false, error: "locked" }, 503);
  if (request.method !== "POST") return j({ ok: false, error: "method" }, 405);
  const b = await request.json().catch(() => null);
  if (!b) return j({ ok: false, error: "bad json" }, 400);

  if (p === "/app/pair") {
    const code = String(b.code || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    const k = "app:code:" + (await sha(code));
    if (code.length !== 16 || !(await env.AMEER.get(k))) return j({ ok: false, error: "bad_code" }, 403);
    try { await importKey(b.key); } catch (e) { return j({ ok: false, error: "bad_key" }, 400); }
    await env.AMEER.delete(k); // one use
    const id = rand(12);
    await env.AMEER.put("app:dev:" + id, JSON.stringify({ id, name: String(b.name || "Android").slice(0, 60), key: b.key, at: new Date().toISOString(), seen: null }));
    return j({ ok: true, device: id });
  }
  if (p === "/app/challenge") {
    const id = String(b.device || "");
    if (!/^[a-f0-9]{24}$/.test(id) || !(await env.AMEER.get("app:dev:" + id))) return j({ ok: false, error: "unknown_device" }, 403);
    const body = `${id}.${Math.floor(Date.now() / 1000) + CHALLENGE_S}.${rand(16)}`;
    return j({ ok: true, challenge: `${body}.${await mac(env, "c|" + body)}` });
  }
  if (p === "/app/login") {
    const ch = String(b.challenge || ""), [id, exp, nonce, sig] = ch.split(".");
    const dev = /^[a-f0-9]{24}$/.test(id || "") && (await env.AMEER.get("app:dev:" + id, { type: "json" }));
    if (!dev || !nonce || !(Number(exp) > Date.now() / 1000) || !same(sig, await mac(env, `c|${id}.${exp}.${nonce}`))) return j({ ok: false, error: "bad_challenge" }, 403);
    if (await env.AMEER.get("app:used:" + nonce)) return j({ ok: false, error: "used" }, 403);
    let good = false;
    try { good = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, await importKey(dev.key), derToRaw(unb64(b.sig)), enc.encode(ch)); } catch (e) { good = false; }
    if (!good) return j({ ok: false, error: "bad_signature" }, 403);
    await Promise.all([env.AMEER.put("app:used:" + nonce, "1", { expirationTtl: 300 }), env.AMEER.put("app:dev:" + id, JSON.stringify({ ...dev, seen: new Date().toISOString() }))]);
    const until = Math.floor(Date.now() / 1000) + SESSION_S;
    return j({ ok: true }, 200, { "set-cookie": `__Host-amr=${id}.${until}.${await mac(env, `s|${id}|${until}`)}; Path=/; Max-Age=${SESSION_S}; Secure; HttpOnly; SameSite=Strict` });
  }
  return j({ ok: false, error: "not found" }, 404);
}
const importKey = (b64) => crypto.subtle.importKey("spki", unb64(b64), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
// Android signs in DER; WebCrypto wants r||s
function derToRaw(d) {
  let i = 2;
  const out = new Uint8Array(64);
  if (d[0] !== 0x30 || d.length > 72) throw new Error("der");
  for (const at of [0, 32]) {
    if (d[i] !== 2) throw new Error("der");
    let v = d.slice(i + 2, i + 2 + d[i + 1]);
    i += 2 + d[i + 1];
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new Error("der");
    out.set(v, at + 32 - v.length);
  }
  return out;
}

// ---------- owner side (behind the owner lock): pair and remove phones ----------
export async function appOwnerApi(request, env, p, json) {
  if (p !== "/api/app") return null;
  const list = async () => (await Promise.all((await env.AMEER.list({ prefix: "app:dev:" })).keys.map((k) => env.AMEER.get(k.name, { type: "json" })))).filter(Boolean).map(({ id, name, at, seen }) => ({ id, name, at, seen }));
  if (request.method === "GET") return json({ ok: true, phones: await list() });
  const b = await request.json().catch(() => null);
  if (b?.op === "code") {
    if (!ready(env)) return json({ ok: false, error: "locked" }, 503);
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const code = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => A[x & 31]).join("");
    await env.AMEER.put("app:code:" + (await sha(code)), "1", { expirationTtl: 600 });
    return json({ ok: true, code: code.replace(/(.{4})(?=.)/g, "$1-"), minutes: 10 });
  }
  if (b?.op === "remove" && /^[a-f0-9]{24}$/.test(b.id || "")) {
    await env.AMEER.delete("app:dev:" + b.id);
    return json({ ok: true, phones: (await list()).filter((x) => x.id !== b.id) });
  }
  return json({ ok: false, error: "bad op" }, 400);
}

function j(o, status = 200, h = {}) {
  return new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", ...h } });
}
