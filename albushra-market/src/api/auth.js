// Account endpoints: register, login, 2FA, email verification, reset.
import { one, run, now, auditNow, limit } from "../lib/db.js";
import { id, digits, sha256, base32, randomBytes, verifyTotp, hashPassword, timingSafeEqual } from "../lib/crypto.js";
import { body, json, str, bad, HttpError, clientIp } from "../lib/http.js";
import { login, createSession, destroySession, requireUser, passwordProblem, breached, isStaff, ROLE_AR } from "../lib/auth.js";
import { sendMail } from "../lib/mail.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function authRoutes(r) {
  r.on("POST", "/api/auth/register", async (c) => {
    const b = await body(c.request);
    if (!(await limit(c.env, `reg:${c.ip}`, 8, 3600e3))) throw new HttpError(429, "محاولات تسجيل كثيرة، حاول لاحقاً");
    const email = str(b.email, { min: 5, max: 160, name: "البريد", pattern: EMAIL }).toLowerCase();
    const name = str(b.name, { min: 2, max: 80, name: "الاسم" });
    if (!b.terms) throw bad("يجب الموافقة على شروط الاستخدام وسياسة الخصوصية");
    const problem = passwordProblem(b.password, email);
    if (problem) throw bad(problem);
    if (b.password !== b.password2) throw bad("كلمتا المرور غير متطابقتين");
    if (await breached(b.password)) throw bad("كلمة المرور هذه ظهرت في تسريبات معروفة، اختر غيرها");
    if (await one(c.env, "SELECT 1 FROM users WHERE email = ?", email)) throw bad("هذا البريد مسجّل. سجّل الدخول أو استعد كلمة المرور");
    const uid = id("u");
    let role = "user";
    // First owner: the email set in BOOTSTRAP_ADMIN_EMAIL becomes system admin once.
    if (c.env.BOOTSTRAP_ADMIN_EMAIL && email === c.env.BOOTSTRAP_ADMIN_EMAIL.toLowerCase() && !(await one(c.env, "SELECT 1 FROM users WHERE role = 'sysadmin'"))) role = "sysadmin";
    await run(c.env, "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)", uid, email, name, await hashPassword(b.password), role, now());
    await auditNow(c.env, uid, "auth.register", `user:${uid}`, { role }, c.ip);
    await sendCode(c.env, uid, email, "verify");
    const u = await one(c.env, "SELECT * FROM users WHERE id = ?", uid);
    return json({ ok: true, user: pub(u) }, 200, { "set-cookie": await createSession(c.env, c.request, u, 0) });
  });

  r.on("POST", "/api/auth/login", async (c) => {
    const b = await body(c.request);
    const { user, cookie } = await login(c.env, c.request, b.email, b.password, b.code);
    return json({ ok: true, user: pub(user), staff: isStaff(user) }, 200, { "set-cookie": cookie });
  });

  r.on("POST", "/api/auth/logout", async (c) => json({ ok: true }, 200, { "set-cookie": await destroySession(c.env, c.request) }));

  r.on("GET", "/api/auth/me", async (c) => {
    if (!c.user) return json({ ok: true, user: null });
    const p = await one(c.env, "SELECT store_name, slug, level, status FROM publishers WHERE user_id = ?", c.user.id);
    const unread = await one(c.env, "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL", c.user.id);
    return json({ ok: true, user: { ...pub(c.user), second_factor: !!c.user.second_factor }, publisher: p, unread: unread.n, staff: isStaff(c.user) });
  });

  r.on("POST", "/api/auth/verify/send", async (c) => {
    const u = await requireUser(c);
    if (u.email_verified) return json({ ok: true, already: true });
    if (!(await limit(c.env, `vsend:${u.id}`, 5, 3600e3))) throw new HttpError(429, "انتظر قليلاً قبل طلب رمز جديد");
    await sendCode(c.env, u.id, u.email, "verify");
    return json({ ok: true });
  });
  r.on("POST", "/api/auth/verify", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    await checkCode(c.env, u.id, "verify", b.code);
    await run(c.env, "UPDATE users SET email_verified = 1 WHERE id = ?", u.id);
    await auditNow(c.env, u.id, "auth.email_verified", `user:${u.id}`, {}, c.ip);
    return json({ ok: true });
  });

  r.on("POST", "/api/auth/forgot", async (c) => {
    const b = await body(c.request);
    if (!(await limit(c.env, `forgot:${c.ip}`, 5, 3600e3))) throw new HttpError(429, "محاولات كثيرة، حاول لاحقاً");
    const u = await one(c.env, "SELECT id, email FROM users WHERE email = ?", String(b.email || "").trim().toLowerCase());
    if (u) await sendCode(c.env, u.id, u.email, "reset");
    return json({ ok: true }); // same answer whether the email exists or not
  });
  r.on("POST", "/api/auth/reset", async (c) => {
    const b = await body(c.request);
    const u = await one(c.env, "SELECT id, email FROM users WHERE email = ?", String(b.email || "").trim().toLowerCase());
    if (!u) throw bad("الرمز غير صحيح أو منتهي");
    await checkCode(c.env, u.id, "reset", b.code);
    const problem = passwordProblem(b.password, u.email);
    if (problem) throw bad(problem);
    if (await breached(b.password)) throw bad("كلمة المرور هذه ظهرت في تسريبات معروفة، اختر غيرها");
    await run(c.env, "UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = 0 WHERE id = ?", await hashPassword(b.password), u.id);
    await run(c.env, "DELETE FROM sessions WHERE user_id = ?", u.id); // log out everywhere
    await auditNow(c.env, u.id, "auth.password_reset", `user:${u.id}`, {}, c.ip);
    return json({ ok: true });
  });

  r.on("POST", "/api/auth/password", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const row = await one(c.env, "SELECT password_hash FROM users WHERE id = ?", u.id);
    const { verifyPassword } = await import("../lib/crypto.js");
    if (!(await verifyPassword(b.current || "", row.password_hash))) throw bad("كلمة المرور الحالية غير صحيحة");
    const problem = passwordProblem(b.password, u.email);
    if (problem) throw bad(problem);
    await run(c.env, "UPDATE users SET password_hash = ? WHERE id = ?", await hashPassword(b.password), u.id);
    await run(c.env, "DELETE FROM sessions WHERE user_id = ?", u.id);
    await auditNow(c.env, u.id, "auth.password_changed", `user:${u.id}`, {}, c.ip);
    return json({ ok: true, relogin: true }, 200, { "set-cookie": await createSession(c.env, c.request, u, u.totp_enabled ? 1 : 0) });
  });

  // TOTP second factor (required for publishers and staff).
  r.on("POST", "/api/auth/2fa/setup", async (c) => {
    const u = await requireUser(c);
    if (u.totp_enabled) throw bad("التحقق بخطوتين مفعّل مسبقاً");
    const secret = base32(randomBytes(20));
    await run(c.env, "UPDATE users SET totp_secret = ? WHERE id = ?", secret, u.id);
    const label = encodeURIComponent(`سوق بشرى:${u.email}`);
    return json({ ok: true, secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent("AlBushra Market")}&digits=6&period=30` });
  });
  r.on("POST", "/api/auth/2fa/enable", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const row = await one(c.env, "SELECT totp_secret FROM users WHERE id = ?", u.id);
    if (!row.totp_secret || !(await verifyTotp(row.totp_secret, b.code))) throw bad("الرمز غير صحيح. تأكد من ساعة الهاتف");
    await run(c.env, "UPDATE users SET totp_enabled = 1 WHERE id = ?", u.id);
    await run(c.env, "DELETE FROM sessions WHERE user_id = ?", u.id);
    await auditNow(c.env, u.id, "auth.2fa_enabled", `user:${u.id}`, {}, c.ip);
    return json({ ok: true }, 200, { "set-cookie": await createSession(c.env, c.request, u, 1) });
  });
  r.on("POST", "/api/auth/2fa/step-up", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    if (!(await limit(c.env, `stepup:${u.id}`, 10, 900e3))) throw new HttpError(429, "محاولات كثيرة");
    const row = await one(c.env, "SELECT totp_secret, totp_enabled FROM users WHERE id = ?", u.id);
    if (!row.totp_enabled || !(await verifyTotp(row.totp_secret, b.code))) throw bad("الرمز غير صحيح");
    await run(c.env, "UPDATE sessions SET second_factor = 1 WHERE id = ?", u.sid);
    return json({ ok: true });
  });

  r.on("GET", "/api/auth/sessions", async (c) => {
    const u = await requireUser(c);
    const { all } = await import("../lib/db.js");
    const rows = await all(c.env, "SELECT id, created_at, expires_at, ip, ua, second_factor FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 20", u.id, now());
    return json({ ok: true, sessions: rows.map((s) => ({ ...s, id: s.id.slice(0, 10), current: s.id === u.sid })) });
  });
  r.on("POST", "/api/auth/sessions/revoke-others", async (c) => {
    const u = await requireUser(c);
    await run(c.env, "DELETE FROM sessions WHERE user_id = ? AND id != ?", u.id, u.sid);
    await auditNow(c.env, u.id, "auth.revoke_others", `user:${u.id}`, {}, c.ip);
    return json({ ok: true });
  });
}

export function pub(u) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, role_ar: ROLE_AR[u.role], email_verified: !!u.email_verified, totp_enabled: !!u.totp_enabled, phone: u.phone || null, kids_age: u.kids_age || null };
}

async function sendCode(env, userId, email, purpose) {
  const code = digits(6);
  await run(env, "INSERT INTO email_codes (user_id, purpose, code_hash, expires_at, attempts) VALUES (?, ?, ?, ?, 0) ON CONFLICT(user_id, purpose) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0",
    userId, purpose, await sha256(`${userId}:${code}`), now() + 15 * 60e3);
  const subject = purpose === "verify" ? "رمز تأكيد بريدك — سوق بشرى" : "رمز استعادة كلمة المرور — سوق بشرى";
  await sendMail(env, email, subject, `رمزك: ${code}\nصالح 15 دقيقة. لا تشاركه مع أحد — فريق سوق بشرى لا يطلبه منك أبداً.`);
  if (env.DEV_MODE) console.log(`[dev] ${purpose} code for ${email}: ${code}`);
}
async function checkCode(env, userId, purpose, code) {
  const row = await one(env, "SELECT * FROM email_codes WHERE user_id = ? AND purpose = ?", userId, purpose);
  if (!row || row.expires_at < now() || row.attempts >= 5) throw bad("الرمز غير صحيح أو منتهي، اطلب رمزاً جديداً");
  if (!timingSafeEqual(row.code_hash, await sha256(`${userId}:${String(code || "").trim()}`))) {
    await run(env, "UPDATE email_codes SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ?", userId, purpose);
    throw bad("الرمز غير صحيح");
  }
  await run(env, "DELETE FROM email_codes WHERE user_id = ? AND purpose = ?", userId, purpose);
}
