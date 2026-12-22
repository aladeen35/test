// Small WebCrypto helpers (work in Workers and Node 22).
const enc = new TextEncoder();
export const te = (s) => enc.encode(s);

export function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function sha256(data) {
  const b = typeof data === "string" ? te(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", b));
}
export function b64url(bytes) {
  let s = "";
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64url(s) {
  const b = atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
export function randomBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}
export function token(n = 32) {
  return b64url(randomBytes(n));
}
export function id(prefix = "") {
  // time-sortable id: 6 bytes time + 8 random bytes
  const t = Date.now().toString(36).padStart(9, "0");
  return prefix + t + hex(randomBytes(6));
}
export function digits(n) {
  const r = randomBytes(n);
  return [...r].map((b) => String(b % 10)).join("");
}
export async function hmacKey(secret, hash = "SHA-256") {
  const raw = typeof secret === "string" ? te(secret) : secret;
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash }, false, ["sign", "verify"]);
}
export async function hmac(secret, data, hash = "SHA-256") {
  const k = await hmacKey(secret, hash);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, typeof data === "string" ? te(data) : data));
}
export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Passwords: PBKDF2-SHA256, 100k iterations (the Workers runtime maximum).
const ITER = 100000;
export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await crypto.subtle.importKey("raw", te(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITER }, key, 256);
  return `pbkdf2$${ITER}$${b64url(salt)}$${b64url(bits)}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, iter, salt, want] = String(stored).split("$");
  if (alg !== "pbkdf2") return false;
  const key = await crypto.subtle.importKey("raw", te(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64url(salt), iterations: Number(iter) }, key, 256);
  return timingSafeEqual(b64url(bits), want);
}

// TOTP (RFC 6238), base32 secrets.
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes) {
  let bits = 0, val = 0, out = "";
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function unbase32(s) {
  const clean = String(s).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, val = 0;
  const out = [];
  for (const c of clean) {
    val = (val << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}
export async function totp(secret, t = Date.now(), step = 30) {
  const counter = Math.floor(t / 1000 / step);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, counter >>> 0);
  new DataView(msg.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  const h = await hmac(unbase32(secret), msg, "SHA-1");
  const o = h[19] & 15;
  const code = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1e6).padStart(6, "0");
}
export async function verifyTotp(secret, code, t = Date.now()) {
  const c = String(code || "").replace(/\D/g, "");
  if (c.length !== 6) return false;
  for (const d of [-1, 0, 1]) if (timingSafeEqual(await totp(secret, t + d * 30000), c)) return true;
  return false;
}

// Short-lived signed tokens (download links, push actions).
export async function sign(secret, payload) {
  const p = b64url(te(JSON.stringify(payload)));
  const s = b64url(await hmac(secret, p));
  return `${p}.${s}`;
}
export async function unsign(secret, tok) {
  const [p, s] = String(tok || "").split(".");
  if (!p || !s) return null;
  const want = b64url(await hmac(secret, p));
  if (!timingSafeEqual(want, s)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(unb64url(p)));
    if (data.exp && data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

// SHA-256 over a ReadableStream without buffering the whole file.
export async function sha256Stream(stream) {
  if (typeof crypto.DigestStream === "function") {
    const ds = new crypto.DigestStream("SHA-256");
    await stream.pipeTo(ds);
    return hex(await ds.digest);
  }
  const { createHash } = await import("node:crypto");
  const h = createHash("sha256");
  for await (const chunk of stream) h.update(chunk);
  return h.digest("hex");
}
