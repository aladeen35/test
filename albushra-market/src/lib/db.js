// Thin D1 helpers + settings + audit log + rate limiting.
export const now = () => Date.now();

export async function one(env, sql, ...args) {
  return (await env.DB.prepare(sql).bind(...args).first()) || null;
}
export async function all(env, sql, ...args) {
  return (await env.DB.prepare(sql).bind(...args).all()).results || [];
}
export async function run(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args).run();
}
export function stmt(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args);
}
export async function batch(env, list) {
  return env.DB.batch(list);
}

let settingsCache = null;
export async function settings(env, fresh = false) {
  if (!fresh && settingsCache && settingsCache.at > Date.now() - 15000) return settingsCache.v;
  const rows = await all(env, "SELECT key, value FROM settings");
  const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  settingsCache = { at: Date.now(), v };
  return v;
}
export function clearSettingsCache() {
  settingsCache = null;
}
export async function setSetting(env, key, value) {
  await run(env, "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, String(value));
  clearSettingsCache();
}

export function audit(env, actorId, action, target, details = {}, ip = null) {
  return stmt(env, "INSERT INTO audit_log (actor_id, action, target, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    actorId || null, action, target || null, JSON.stringify(details), ip, now());
}
export async function auditNow(env, ...a) {
  await audit(env, ...a).run();
}

// Fixed-window rate limit stored in D1. Returns true when allowed.
export async function limit(env, key, max, windowMs) {
  const t = now();
  const row = await one(env,
    `INSERT INTO rate_limits (k, n, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(k) DO UPDATE SET n = CASE WHEN reset_at < ? THEN 1 ELSE n + 1 END,
                                  reset_at = CASE WHEN reset_at < ? THEN ? ELSE reset_at END
     RETURNING n`, key, t + windowMs, t, t, t + windowMs);
  return !row || row.n <= max;
}

export const parse = (s, d = {}) => {
  try {
    return s ? JSON.parse(s) : d;
  } catch {
    return d;
  }
};

// Arabic-aware normalization for search.
export function normalizeAr(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
