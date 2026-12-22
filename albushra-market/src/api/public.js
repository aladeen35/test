// Public catalog, downloads, reports and help tickets.
import { one, all, run, now, limit, settings, auditNow, batch, stmt } from "../lib/db.js";
import { json, body, str, bad, notFound, HttpError, int, redirect } from "../lib/http.js";
import { listItems, itemDetail } from "../lib/catalog.js";
import { sign, unsign, sha256, id } from "../lib/crypto.js";
import { appSecret } from "../lib/secret.js";
import { notifyStaff } from "../lib/notify.js";

export function publicRoutes(r) {
  r.on("GET", "/api/items", async (c) => {
    const q = c.url.searchParams;
    const items = await listItems(c.env, {
      type: ["app", "game", "book"].includes(q.get("type")) ? q.get("type") : null, category: q.get("category"), q: q.get("q"),
      sort: q.get("sort") || "new", limit: Number(q.get("limit")) || 24, offset: Number(q.get("offset")) || 0, store: q.get("store"),
    });
    return json({ ok: true, items });
  });
  r.on("GET", "/api/items/:slug", async (c) => {
    const it = await itemDetail(c.env, c.params.slug, { viewer: c.user });
    if (!it) throw notFound();
    let owned = false;
    if (c.user) owned = !!(await one(c.env, "SELECT 1 FROM entitlements WHERE user_id = ? AND item_id = ? AND revoked_at IS NULL", c.user.id, it.id));
    return json({ ok: true, item: it, owned });
  });
  r.on("GET", "/api/categories", async (c) => json({ ok: true, categories: await all(c.env, "SELECT * FROM categories ORDER BY type, sort") }));

  // Download: entitlement is checked here, on the server, every time.
  r.on("POST", "/api/items/:id/download", async (c) => {
    const s = await settings(c.env);
    if (s.emergency_downloads_off === "1") throw new HttpError(503, "التنزيلات متوقفة مؤقتاً لأسباب أمنية. تابع صفحة الحالة");
    const it = await one(c.env, "SELECT * FROM items WHERE id = ?", c.params.id);
    if (!it || !it.current_version_id) throw notFound();
    const isOwner = c.user && c.user.id === it.publisher_id;
    if (it.status !== "published" && !isOwner) throw new HttpError(410, "هذا العمل غير متاح حالياً");
    if (it.price > 0 && !isOwner) {
      if (!c.user) throw new HttpError(401, "سجّل الدخول لتنزيل ما اشتريته", { login: true });
      const ent = await one(c.env, "SELECT 1 FROM entitlements WHERE user_id = ? AND item_id = ? AND revoked_at IS NULL", c.user.id, it.id);
      if (!ent) throw new HttpError(402, "اشترِ هذا العمل أولاً");
    }
    if (!(await limit(c.env, `dl:${c.user ? c.user.id : c.ip}`, 60, 3600e3))) throw new HttpError(429, "تنزيلات كثيرة، حاول بعد قليل");
    const tok = await sign(await appSecret(c.env), { v: it.current_version_id, i: it.id, u: c.user ? c.user.id : null, exp: now() + 5 * 60e3 });
    // Count real, de-duplicated downloads (one per account, or per IP per day).
    const day = new Date().toISOString().slice(0, 10);
    const key = c.user ? c.user.id : "ip:" + (await sha256(`${c.ip}:${day}`)).slice(0, 24);
    const ins = await run(c.env, "INSERT OR IGNORE INTO downloads (user_key, item_id, version_id, day, created_at) VALUES (?, ?, ?, ?, ?)", key, it.id, it.current_version_id, day, now());
    if (ins.meta && ins.meta.changes) await run(c.env, "UPDATE items SET downloads = downloads + 1 WHERE id = ?", it.id);
    return json({ ok: true, url: `/dl/${tok}` });
  });

  r.on("GET", "/dl/:token", async (c) => {
    const t = await unsign(await appSecret(c.env), c.params.token);
    if (!t) throw new HttpError(410, "انتهت صلاحية رابط التنزيل، اطلبه من صفحة العمل مجدداً");
    const v = await one(c.env, "SELECT v.*, i.slug, i.type FROM versions v JOIN items i ON i.id = v.item_id WHERE v.id = ?", t.v);
    if (!v) throw notFound();
    const range = c.request.headers.get("range");
    const obj = await c.env.FILES.get(v.file_key, range ? { range: c.request.headers } : undefined);
    if (!obj) throw notFound();
    const ext = v.type !== "book" ? "apk" : v.file_key.endsWith(".mp3") ? "mp3" : "pdf";
    const h = new Headers({
      "content-type": { apk: "application/vnd.android.package-archive", pdf: "application/pdf", mp3: "audio/mpeg" }[ext],
      "content-disposition": `attachment; filename="${v.slug}-${(v.version_name || "1").replace(/[^\w.-]/g, "")}.${ext}"`,
      "cache-control": "private, no-store", "x-content-sha256": v.sha256 || "", "accept-ranges": "bytes", "x-content-type-options": "nosniff",
    });
    if (obj.range && range) {
      const { offset = 0, length = obj.size } = obj.range;
      h.set("content-range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
      h.set("content-length", String(length));
      return new Response(obj.body, { status: 206, headers: h });
    }
    h.set("content-length", String(obj.size));
    return new Response(obj.body, { headers: h });
  });

  // Public media (icons, screenshots, logos). Private prefixes never served here.
  r.on("GET", "/m/media/:a/:b", async (c) => serveMedia(c, `media/${c.params.a}/${c.params.b}`));
  r.on("GET", "/m/books/:a", async (c) => serveMedia(c, `books/${c.params.a}`));

  r.on("POST", "/api/reports", async (c) => {
    const b = await body(c.request);
    if (!(await limit(c.env, `report:${c.user ? c.user.id : c.ip}`, 10, 3600e3))) throw new HttpError(429, "بلاغات كثيرة، حاول لاحقاً");
    const type = ["item", "review", "store", "copyright", "security"].includes(b.targetType) ? b.targetType : null;
    if (!type) throw bad("نوع البلاغ غير صحيح");
    const reason = str(b.reason, { min: 2, max: 60, name: "السبب" });
    const rid = id("r");
    await run(c.env, "INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, contact, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      rid, c.user ? c.user.id : null, type, str(b.targetId, { min: 1, max: 80, name: "الهدف" }), reason, str(b.details, { max: 3000, name: "التفاصيل" }), str(b.contact, { max: 160 }) || null, now());
    const urgent = type === "security" || /ضار|خبيث|احتيال|malware|سرقة/.test(reason + (b.details || ""));
    await notifyStaff(c.env, c, urgent ? "report.security" : "report.new", urgent ? "بلاغ أمني عاجل" : "بلاغ جديد", `${reason} — ${String(b.details || "").slice(0, 120)}`, `/reports/${rid}`);
    return json({ ok: true, id: rid });
  });

  r.on("POST", "/api/tickets", async (c) => {
    const b = await body(c.request);
    if (!(await limit(c.env, `ticket:${c.user ? c.user.id : c.ip}`, 6, 3600e3))) throw new HttpError(429, "طلبات كثيرة، حاول لاحقاً");
    const tid = id("t");
    const email = c.user ? c.user.email : str(b.email, { min: 5, max: 160, name: "البريد", pattern: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/ });
    await batch(c.env, [
      stmt(c.env, "INSERT INTO tickets (id, user_id, email, subject, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", tid, c.user ? c.user.id : null, email, str(b.subject, { min: 3, max: 120, name: "الموضوع" }), now(), now()),
      stmt(c.env, "INSERT INTO ticket_messages (id, ticket_id, author_id, staff, body, created_at) VALUES (?, ?, ?, 0, ?, ?)", id("tm"), tid, c.user ? c.user.id : null, str(b.body, { min: 5, max: 5000, name: "الرسالة" }), now()),
    ]);
    await notifyStaff(c.env, c, "ticket.new", "تذكرة دعم جديدة", String(b.subject).slice(0, 100), `/support/${tid}`);
    return json({ ok: true, id: tid });
  });

  // Public transparency numbers (distinctive: the platform shows its work).
  r.on("GET", "/api/transparency", async (c) => json({ ok: true, ...(await transparency(c.env)) }));
}

export async function transparency(env) {
  const since = now() - 90 * 86400e3;
  const d = await one(env, `SELECT
    SUM(CASE WHEN stage IN ('approved','superseded') THEN 1 ELSE 0 END) AS approved,
    SUM(CASE WHEN stage = 'rejected' THEN 1 ELSE 0 END) AS rejected,
    SUM(CASE WHEN stage = 'auto_rejected' THEN 1 ELSE 0 END) AS auto_rejected,
    SUM(CASE WHEN stage = 'changes_requested' THEN 1 ELSE 0 END) AS changes,
    AVG(CASE WHEN decided_at IS NOT NULL THEN (decided_at - submitted_at) / 3600000.0 END) AS avg_hours
    FROM versions WHERE submitted_at > ?`, since);
  const pubs = await one(env, "SELECT COUNT(*) AS n FROM publishers WHERE level >= 2 AND status = 'verified'");
  const items = await one(env, "SELECT COUNT(*) AS n FROM items WHERE status = 'published'");
  const removed = await one(env, "SELECT COUNT(*) AS n FROM items WHERE status IN ('suspended','removed')");
  const reports = await one(env, "SELECT COUNT(*) AS n, SUM(CASE WHEN status != 'open' THEN 1 ELSE 0 END) AS handled FROM reports WHERE created_at > ?", since);
  return { window_days: 90, reviews: d, verified_publishers: pubs.n, published_items: items.n, removed_items: removed.n, reports };
}

async function serveMedia(c, key) {
  const obj = await c.env.FILES.get(key);
  if (!obj) throw notFound();
  return new Response(obj.body, {
    headers: { "content-type": obj.httpMetadata?.contentType || "application/octet-stream", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox" },
  });
}
