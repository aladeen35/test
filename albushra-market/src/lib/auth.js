// Accounts, sessions, second factor and role checks.
import { one, run, now, auditNow, limit } from "./db.js";
import { sha256, token, verifyPassword, hashPassword, verifyTotp } from "./crypto.js";
import { cookie, setCookie, clientIp, HttpError, forbidden, bad } from "./http.js";

export const COOKIE = "bm_s";
const DAY = 86400e3;
export const STAFF_ROLES = ["content_reviewer", "kyc_reviewer", "finance", "sysadmin"];
export const ROLE_AR = {
  user: "مستخدم", publisher: "ناشر", content_reviewer: "مراجع محتوى", kyc_reviewer: "مراجع توثيق",
  finance: "مدير مالي", sysadmin: "مدير نظام",
};
// Which staff role may act on which area (separation of duties).
export const CAN = {
  content: ["content_reviewer", "sysadmin"],
  kyc: ["kyc_reviewer", "sysadmin"],
  finance: ["finance", "sysadmin"],
  reports: ["content_reviewer", "sysadmin"],
  support: ["content_reviewer", "kyc_reviewer", "finance", "sysadmin"],
  emergency: ["content_reviewer", "sysadmin"],
  team: ["sysadmin"],
  settings: ["sysadmin"],
  audit: ["sysadmin", "finance"],
  overview: STAFF_ROLES,
};
export const isStaff = (u) => !!u && STAFF_ROLES.includes(u.role);

export async function createSession(env, request, user, secondFactor = 0) {
  const raw = token(32);
  const ttl = isStaff(user) ? 0.5 * DAY : 30 * DAY; // staff sessions are short-lived
  await run(env, "INSERT INTO sessions (id, user_id, created_at, expires_at, second_factor, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?)",
    await sha256(raw), user.id, now(), now() + ttl, secondFactor ? 1 : 0, clientIp(request), (request.headers.get("user-agent") || "").slice(0, 200));
  return setCookie(COOKIE, raw, { maxAge: Math.floor(ttl / 1000), secure: !env.DEV_MODE });
}

export async function currentSession(env, request) {
  const raw = cookie(request, COOKIE);
  if (!raw) return null;
  const sid = await sha256(raw);
  const row = await one(env,
    `SELECT s.id AS sid, s.second_factor, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ?`, sid, now());
  if (!row || row.status !== "active") return null;
  const { password_hash, totp_secret, ...user } = row;
  user.has_totp = !!row.totp_enabled;
  return user;
}

export async function destroySession(env, request) {
  const raw = cookie(request, COOKIE);
  if (raw) await run(env, "DELETE FROM sessions WHERE id = ?", await sha256(raw));
  return setCookie(COOKIE, "", { maxAge: 0, secure: !env.DEV_MODE });
}

export async function requireUser(ctx) {
  if (!ctx.user) throw new HttpError(401, "سجّل الدخول أولاً", { login: true });
  return ctx.user;
}

// Staff must use a second factor on every session, and (when configured)
// also pass Cloudflare Access on the admin host.
export async function requireStaff(ctx, area) {
  const u = await requireUser(ctx);
  if (!isStaff(u)) throw forbidden("هذه الصفحة لفريق الإدارة فقط");
  if (!u.totp_enabled && !ctx.env.DEV_MODE) throw new HttpError(403, "فعّل التحقق بخطوتين أولاً", { setup2fa: true });
  if (!u.second_factor && !ctx.env.DEV_MODE) throw new HttpError(401, "أدخل رمز التحقق بخطوتين", { need2fa: true });
  if (area && !CAN[area].includes(u.role)) throw forbidden("دورك لا يسمح بهذا الإجراء (فصل المهام)");
  return u;
}

export async function login(env, request, email, password, code) {
  const ip = clientIp(request);
  if (!(await limit(env, `login:ip:${ip}`, 20, 15 * 60e3))) throw new HttpError(429, "محاولات كثيرة، حاول بعد ربع ساعة");
  const u = await one(env, "SELECT * FROM users WHERE email = ?", String(email || "").trim().toLowerCase());
  if (!u) {
    await verifyPassword(password, "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAA"); // equal timing
    throw bad("البريد أو كلمة المرور غير صحيحة");
  }
  if (u.locked_until > now()) throw new HttpError(429, "الحساب مقفل مؤقتاً بعد محاولات خاطئة، حاول لاحقاً");
  if (!(await verifyPassword(password, u.password_hash))) {
    const n = u.failed_logins + 1;
    const lock = n >= 5 ? now() + Math.min(2 ** (n - 5), 64) * 60e3 : 0; // growing delay
    await run(env, "UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", n, lock, u.id);
    throw bad("البريد أو كلمة المرور غير صحيحة");
  }
  if (u.status !== "active") throw forbidden("الحساب موقوف. تواصل مع الدعم");
  let second = 0;
  if (u.totp_enabled) {
    if (!code) throw new HttpError(401, "أدخل رمز التحقق بخطوتين", { need2fa: true });
    if (!(await verifyTotp(u.totp_secret, code))) throw bad("رمز التحقق غير صحيح");
    second = 1;
  }
  await run(env, "UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?", u.id);
  await auditNow(env, u.id, "auth.login", `user:${u.id}`, { second }, ip);
  return { user: u, cookie: await createSession(env, request, u, second) };
}

export function passwordProblem(pw, email) {
  const p = String(pw || "");
  if (p.length < 10) return "كلمة المرور 10 أحرف على الأقل";
  if (p.length > 128) return "كلمة المرور طويلة جداً";
  if (email && p.toLowerCase().includes(String(email).split("@")[0].toLowerCase())) return "لا تجعل كلمة المرور تحتوي اسم بريدك";
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (kinds < 2 && !/[؀-ۿ]/.test(p)) return "اخلط حروفاً وأرقاماً أو رموزاً";
  return null;
}

// Known-breached password check (k-anonymity; only 5 hash chars leave us).
export async function breached(pw) {
  try {
    const h = (await sha1hex(pw)).toUpperCase();
    const r = await fetch(`https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`, { headers: { "add-padding": "true" }, cf: { cacheTtl: 86400 } });
    if (!r.ok) return false;
    const t = await r.text();
    return t.split("\n").some((l) => l.startsWith(h.slice(5)) && !l.trim().endsWith(":0"));
  } catch {
    return false;
  }
}
async function sha1hex(s) {
  const d = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export { hashPassword };

// ---- Publisher API tokens (automated publishing from CI)
// Only these endpoints accept a token; everything else needs a real session.
export const TOKEN_ROUTES = [
  ["GET", /^\/api\/auth\/me$/], ["GET", /^\/api\/categories$/], ["GET", /^\/api\/publisher\/overview$/],
  ["POST", /^\/api\/publisher\/items$/], ["POST", /^\/api\/publisher\/items\/[\w]+\/versions$/],
  ["GET", /^\/api\/publisher\/versions\/[\w]+$/], ["PUT", /^\/api\/publisher\/versions\/[\w]+$/],
  ["POST", /^\/api\/publisher\/versions\/[\w]+\/(upload|submit)$/],
  ["GET", /^\/api\/publisher\/uploads\/[\w]+$/], ["PUT", /^\/api\/publisher\/uploads\/[\w]+\/\d+$/], ["POST", /^\/api\/publisher\/uploads\/[\w]+\/complete$/],
  ["POST", /^\/api\/upload$/], ["POST", /^\/api\/publisher\/external$/],
];
export async function tokenSession(env, request, url) {
  const h = request.headers.get("authorization") || "";
  const m = /^Bearer (bmk_[A-Za-z0-9_-]{30,})$/.exec(h);
  if (!m) throw new HttpError(401, "مفتاح غير صالح");
  if (!TOKEN_ROUTES.some(([meth, re]) => meth === request.method && re.test(url.pathname))) throw forbidden("مفتاح النشر الآلي لا يسمح بهذا الإجراء");
  if (url.pathname === "/api/upload" && url.searchParams.get("purpose") !== "media") throw forbidden("مفتاح النشر الآلي يرفع صور الوسائط فقط");
  const row = await one(env, `SELECT t.id AS token_id, u.* FROM api_tokens t JOIN users u ON u.id = t.user_id JOIN publishers p ON p.user_id = u.id
    WHERE t.token_hash = ? AND t.revoked_at IS NULL AND t.expires_at > ? AND u.status = 'active' AND p.status = 'verified'`, await sha256(m[1]), now());
  if (!row) throw new HttpError(401, "المفتاح ملغى أو منتهٍ أو المتجر غير نشط");
  await run(env, "UPDATE api_tokens SET last_used_at = ?, last_ip = ? WHERE id = ?", now(), clientIp(request), row.token_id);
  const { password_hash, totp_secret, ...user } = row;
  user.via_token = row.token_id;
  user.second_factor = 0;
  return user;
}
