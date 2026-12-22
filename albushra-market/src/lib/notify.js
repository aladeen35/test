// One place that records a notification and pushes it to phones.
// Staff events go to every staff member whose role covers the area, on every
// device they enabled; user events go to that user (and email when asked).
import { all, run, now } from "./db.js";
import { id } from "./crypto.js";
import { sendPush } from "./push.js";
import { sendMail } from "./mail.js";
import { CAN } from "./auth.js";

// kind -> area (who receives it) + whether it is urgent
export const STAFF_EVENTS = {
  "submission.new": { area: "content", icon: "📦" },
  "submission.red": { area: "content", icon: "⛔", urgent: true },
  "submission.sla": { area: "content", icon: "⏰", urgent: true },
  "kyc.new": { area: "kyc", icon: "🪪" },
  "kyc.sla": { area: "kyc", icon: "⏰" },
  "payment.new": { area: "finance", icon: "💳" },
  "payment.mismatch": { area: "finance", icon: "⚠️", urgent: true },
  "refund.new": { area: "finance", icon: "↩️" },
  "payout.new": { area: "finance", icon: "🏦" },
  "payout.second": { area: "finance", icon: "👥", urgent: true },
  "report.new": { area: "reports", icon: "🚩" },
  "report.security": { area: "emergency", icon: "🛑", urgent: true },
  "rescan.alert": { area: "emergency", icon: "🛑", urgent: true },
  "ticket.new": { area: "support", icon: "💬" },
  "system": { area: "team", icon: "⚙️" },
};

export async function notifyStaff(env, ctx, kind, title, body, url) {
  const ev = STAFF_EVENTS[kind] || STAFF_EVENTS.system;
  const roles = CAN[ev.area];
  await run(env, "INSERT INTO notifications (id, user_id, kind, title, body, url, roles, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)",
    id("n"), kind, title, body || "", url || null, roles.join(","), now());
  const ph = roles.map(() => "?").join(",");
  const subs = await all(env,
    `SELECT p.* FROM push_subs p JOIN users u ON u.id = p.user_id WHERE u.status = 'active' AND u.role IN (${ph})`, ...roles);
  const msg = { title: `${ev.icon} ${title}`, body, url: url || "/", tag: kind, kind, urgent: !!ev.urgent, at: now() };
  const job = fanout(env, subs, msg, ev.urgent);
  if (ctx && ctx.waitUntil) ctx.waitUntil(job);
  else await job;
}

export async function notifyUser(env, ctx, userId, kind, title, body, url, { email } = {}) {
  await run(env, "INSERT INTO notifications (id, user_id, kind, title, body, url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    id("n"), userId, kind, title, body || "", url || null, now());
  const subs = await all(env, "SELECT * FROM push_subs WHERE user_id = ?", userId);
  const jobs = [fanout(env, subs, { title, body, url: url || "/", tag: kind, kind, at: now() }, false)];
  if (email) jobs.push(sendMail(env, email, title, `${body}\n\n${url ? (env.MARKET_ORIGIN || "https://albushra.app") + url : ""}`));
  const job = Promise.all(jobs);
  if (ctx && ctx.waitUntil) ctx.waitUntil(job);
  else await job;
}

async function fanout(env, subs, msg, urgent) {
  const results = await Promise.all(subs.map(async (s) => {
    const prefs = JSON.parse(s.prefs_json || "{}");
    if (prefs.muted && prefs.muted.includes(msg.kind)) return "skip";
    if (prefs.quiet && !urgent && inQuiet(prefs.quiet)) return "skip";
    const r = await sendPush(env, s, msg, { urgency: urgent ? "high" : "normal" });
    if (r === "gone") await run(env, "DELETE FROM push_subs WHERE endpoint = ?", s.endpoint);
    else if (r === "ok") await run(env, "UPDATE push_subs SET last_ok_at = ? WHERE endpoint = ?", now(), s.endpoint);
    return r;
  }));
  return results;
}

// quiet = {from: 23, to: 7} in Khartoum/Riyadh time (UTC+2 / UTC+3 -> use UTC+3)
function inQuiet(q) {
  const h = (new Date().getUTCHours() + 3) % 24;
  return q.from > q.to ? h >= q.from || h < q.to : h >= q.from && h < q.to;
}
