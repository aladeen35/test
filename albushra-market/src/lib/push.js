// Web Push from a Worker: VAPID (RFC 8292) + aes128gcm payload encryption (RFC 8291).
// No third-party service: notifications go straight to the browser's push
// service (FCM for Chrome/Android), so the admin phone gets them instantly.
import { b64url, unb64url, te, randomBytes } from "./crypto.js";
import { one, run } from "./db.js";

const concat = (...a) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of a) {
    out.set(x, o);
    o += x.length;
  }
  return out;
};
async function hmac(key, data) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

// VAPID keys: from secrets if set, otherwise generated once and kept in D1.
let vapidCache = null;
export async function vapid(env) {
  if (vapidCache) return vapidCache;
  let jwk = env.VAPID_PRIVATE_JWK ? JSON.parse(env.VAPID_PRIVATE_JWK) : null;
  if (!jwk) {
    const row = await one(env, "SELECT value FROM settings WHERE key = 'vapid_jwk'");
    if (row) jwk = JSON.parse(row.value);
  }
  if (!jwk) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
    await run(env, "INSERT OR IGNORE INTO settings (key, value) VALUES ('vapid_jwk', ?)", JSON.stringify(jwk));
    jwk = JSON.parse((await one(env, "SELECT value FROM settings WHERE key = 'vapid_jwk'")).value);
  }
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const pub = b64url(concat(new Uint8Array([4]), unb64url(jwk.x), unb64url(jwk.y)));
  vapidCache = { key, pub };
  return vapidCache;
}

async function vapidHeader(env, endpoint) {
  const { key, pub } = await vapid(env);
  const aud = new URL(endpoint).origin;
  const h = b64url(te(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const p = b64url(te(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || "mailto:security@albushra.app" })));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te(`${h}.${p}`)));
  return `vapid t=${h}.${p}.${b64url(sig)}, k=${pub}`;
}

export async function encrypt(payload, p256dh, auth, { salt = randomBytes(16), asKeys } = {}) {
  const uaPublic = unb64url(p256dh);
  const authSecret = unb64url(auth);
  const as = asKeys || (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]));
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const prkKey = await hmac(authSecret, shared);
  const ikm = await hmac(prkKey, concat(te("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(te("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(te("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const plain = concat(te(payload), new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plain));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  return concat(header, asPublic, cipher);
}

// Sends to one subscription. Returns "ok" | "gone" | "error".
export async function sendPush(env, sub, message, { urgency = "high", ttl = 86400 } = {}) {
  try {
    const bodyBytes = await encrypt(JSON.stringify(message), sub.p256dh, sub.auth);
    const r = await fetch(sub.endpoint, {
      method: "POST",
      headers: {
        authorization: await vapidHeader(env, sub.endpoint),
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        ttl: String(ttl),
        urgency,
        ...(message.tag ? { topic: String(message.tag).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) } : {}),
      },
      body: bodyBytes,
    });
    if (r.status === 404 || r.status === 410) return "gone";
    return r.ok ? "ok" : "error";
  } catch (e) {
    console.error("push", e);
    return "error";
  }
}
