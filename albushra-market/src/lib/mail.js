// Email through Resend's HTTP API when RESEND_API_KEY is set. Without it
// (local dev), the message is logged so the flow stays testable.
export async function sendMail(env, to, subject, text) {
  if (!env.RESEND_API_KEY) {
    console.log(`[mail] to=${to} subject=${subject}\n${text}`);
    return { ok: true, dev: true };
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM || "سوق بشرى <no-reply@albushra.app>", to: [to], subject, text }),
  });
  if (!r.ok) console.error("mail failed", r.status, await r.text());
  return { ok: r.ok };
}
