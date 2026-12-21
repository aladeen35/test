// HTTP helpers shared by every route.
export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
export const bad = (msg, extra) => new HttpError(400, msg, extra);
export const forbidden = (msg = "غير مسموح") => new HttpError(403, msg);
export const notFound = (msg = "غير موجود") => new HttpError(404, msg);

const SEC = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(self), microphone=(), geolocation=(), payment=()",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "cross-origin-opener-policy": "same-origin",
};
export const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; " +
  "font-src 'self'; connect-src 'self' blob:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

export function secure(headers) {
  for (const [k, v] of Object.entries(SEC)) if (!headers.has(k)) headers.set(k, v);
  if (!headers.has("content-security-policy")) headers.set("content-security-policy", CSP);
  if (!headers.has("x-frame-options")) headers.set("x-frame-options", "DENY");
  return headers;
}

export function json(data, status = 200, extra = {}) {
  const h = secure(new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra }));
  return new Response(JSON.stringify(data), { status, headers: h });
}
export function html(body, status = 200, extra = {}) {
  const h = secure(new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...extra }));
  return new Response(body, { status, headers: h });
}
export function redirect(to, status = 302, extra = {}) {
  return new Response(null, { status, headers: secure(new Headers({ location: to, ...extra })) });
}

export function errorResponse(e) {
  if (e instanceof HttpError) return json({ ok: false, error: e.message, ...(e.extra || {}) }, e.status);
  console.error("unhandled", e && e.stack ? e.stack : e);
  return json({ ok: false, error: "خطأ غير متوقع في الخادم" }, 500);
}

export async function body(request, limit = 1_000_000) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > limit) throw bad("الطلب أكبر من المسموح");
  const t = request.headers.get("content-type") || "";
  if (!t.includes("application/json")) throw bad("يتوقع الخادم JSON");
  try {
    return await request.json();
  } catch {
    throw bad("JSON غير صالح");
  }
}

export function cookie(request, name) {
  const c = request.headers.get("cookie") || "";
  const m = c.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : null;
}
export function setCookie(name, value, { maxAge, path = "/", secure: sec = true } = {}) {
  let c = `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; SameSite=Lax`;
  if (sec) c += "; Secure";
  if (maxAge !== undefined) c += `; Max-Age=${maxAge}`;
  return c;
}

export function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "0.0.0.0";
}

// State-changing API calls must come from our own pages: same-origin fetches
// send Origin, and we also require a custom header (forces CORS preflight).
export function assertSameOrigin(request, url, dev = false) {
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  if (origin && origin !== url.origin && !dev) throw forbidden("مصدر الطلب غير موثوق");
  if (request.headers.get("x-bushra") !== "1") throw forbidden("ترويسة مفقودة");
}

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function str(v, { min = 0, max = 200, name = "الحقل", pattern } = {}) {
  const s = String(v ?? "").trim();
  if (s.length < min) throw bad(`${name}: ${min ? `${min} أحرف على الأقل` : "مطلوب"}`);
  if (s.length > max) throw bad(`${name}: ${max} حرفاً كحد أقصى`);
  if (pattern && s && !pattern.test(s)) throw bad(`${name}: صيغة غير صحيحة`);
  return s;
}
export function int(v, { min = 0, max = Number.MAX_SAFE_INTEGER, name = "الرقم" } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${name}: رقم غير صالح`);
  return n;
}
