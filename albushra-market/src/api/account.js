// Signed-in user: library, orders and payment proof, refunds, reviews,
// notifications, push subscriptions and small file uploads.
import { one, all, run, now, limit, settings, audit, batch, stmt, parse, auditNow } from "../lib/db.js";
import { json, body, str, bad, notFound, HttpError, int, forbidden } from "../lib/http.js";
import { requireUser, isStaff } from "../lib/auth.js";
import { id, digits, token } from "../lib/crypto.js";
import { notifyStaff, notifyUser } from "../lib/notify.js";
import { vapid } from "../lib/push.js";
import { sniffImage, sniffVideo, ownKey, mediaUrl } from "../lib/files.js";
import { card, CARD_SQL } from "../lib/catalog.js";
import { priceTarget, applyCoupon, grantStmts } from "./engage.js";
import { settleOps, walletBalance } from "./wallet.js";
import { checkParentPin } from "./content.js";

export function accountRoutes(r) {
  r.on("GET", "/api/me/library", async (c) => {
    const u = await requireUser(c);
    const owned = await all(c.env, `${CARD_SQL} JOIN entitlements e ON e.item_id = i.id AND e.user_id = ? AND e.revoked_at IS NULL ORDER BY e.granted_at DESC`, u.id);
    const downloaded = await all(c.env, `${CARD_SQL} JOIN downloads d ON d.item_id = i.id AND d.user_key = ? WHERE i.price = 0 ORDER BY d.created_at DESC LIMIT 60`, u.id);
    return json({ ok: true, owned: owned.map(card), downloaded: downloaded.map(card) });
  });

  r.on("GET", "/api/me/orders", async (c) => {
    const u = await requireUser(c);
    const rows = await all(c.env, `SELECT o.number, o.amount, o.currency, o.status, o.method, o.payment_ref, o.created_at, o.paid_at, o.expires_at, o.note,
      COALESCE((SELECT title FROM bundles WHERE id = o.bundle_id), i.title) AS title, i.slug, i.type, i.icon_key, o.bundle_id, o.list_price, o.coupon_code, (SELECT status FROM refunds WHERE order_id = o.id ORDER BY created_at DESC LIMIT 1) AS refund_status
      FROM orders o JOIN items i ON i.id = o.item_id WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT 100`, u.id);
    return json({ ok: true, orders: rows.map((o) => ({ ...o, icon: mediaUrl(o.icon_key) })) });
  });

  r.on("POST", "/api/orders", async (c) => {
    const u = await requireUser(c);
    if (!u.email_verified) throw new HttpError(403, "أكّد بريدك الإلكتروني قبل الشراء", { verifyEmail: true });
    const b = await body(c.request);
    if (u.kids_age) await checkParentPin(c.env, u, b.parentPin);
    const gift = !!b.gift;
    const target = await priceTarget(c.env, b);
    const it = target.kind === "item" ? target.item : null;
    if (target.kind === "bundle" && target.items.length < 2) throw bad("الحزمة غير متاحة حالياً");
    if (target.price <= 0) throw bad("هذا العمل مجاني، نزّله مباشرة");
    if (target.publisher_id === u.id) throw bad("لا يمكنك شراء عملك");
    const ownedN = (await one(c.env, `SELECT COUNT(*) AS n FROM entitlements WHERE user_id = ? AND revoked_at IS NULL AND item_id IN (${target.items.map(() => "?").join(",")})`, u.id, ...target.items.map((x) => x.id))).n;
    if (!gift && ownedN >= target.items.length) throw bad("اشتريت هذا العمل مسبقاً، تجده في مكتبتك");
    const open = gift ? null : it
      ? await one(c.env, "SELECT number FROM orders WHERE user_id = ? AND item_id = ? AND bundle_id IS NULL AND status IN ('awaiting_payment','awaiting_verification','needs_review')", u.id, it.id)
      : await one(c.env, "SELECT number FROM orders WHERE user_id = ? AND bundle_id = ? AND status IN ('awaiting_payment','awaiting_verification','needs_review')", u.id, target.bundle.id);
    if (open && !b.coupon) return json({ ok: true, number: open.number, existing: true });
    if (!(await limit(c.env, `order:${u.id}`, 10, 3600e3))) throw new HttpError(429, "طلبات كثيرة، حاول لاحقاً");
    const q = await applyCoupon(c.env, u.id, target, b.coupon);
    const s = await settings(c.env);
    const commission = Math.round((q.price * Number(s.commission_pct)) / 100);
    const number = `BM-${new Date().toISOString().slice(2, 7).replace("-", "")}-${digits(5)}`;
    const oid = id("o");
    const free = q.price === 0;
    const useWallet = !free && !!b.useWallet;
    if (useWallet && (await walletBalance(c.env, u.id)) < q.price) throw bad("رصيد المحفظة لا يكفي، اشحنها أو ادفع بتحويل بنكك");
    const paidNow = free || useWallet;
    const ops = [
      ...(open ? [stmt(c.env, "UPDATE orders SET status = 'cancelled', note = 'استُبدل بطلب بكود خصم' WHERE number = ? AND status = 'awaiting_payment'", open.number)] : []),
      stmt(c.env, `INSERT INTO orders (id, number, user_id, item_id, publisher_id, amount, commission, method, status, created_at, expires_at, bundle_id, coupon_code, list_price, paid_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, oid, number, u.id, target.itemId, target.publisher_id, q.price, commission, free ? "coupon" : useWallet ? "wallet" : "bankak",
        "awaiting_payment", now(), now() + Number(s.order_ttl_hours) * 3600e3, target.bundle?.id || null, q.code, target.price, null),
      stmt(c.env, "UPDATE orders SET gift = ?, gift_message = ? WHERE id = ?", gift ? 1 : 0, gift ? str(b.giftMessage, { max: 300 }) || null : null, oid),
      audit(c.env, u.id, "order.created", `order:${oid}`, { number, amount: q.price, list: target.price, coupon: q.code, bundle: target.bundle?.id }, c.ip),
    ];
    if (q.code) ops.push(
      stmt(c.env, "INSERT INTO coupon_uses (code, user_id, order_id, created_at) VALUES (?, ?, ?, ?)", q.code, u.id, oid, now()),
      stmt(c.env, "UPDATE coupons SET used = used + 1 WHERE code = ?", q.code),
    );
    let giftCode = null;
    if (paidNow) {
      if (useWallet) ops.push(stmt(c.env, "INSERT INTO wallet_tx (id, user_id, kind, amount, order_id, note, created_at) VALUES (?, ?, 'purchase', ?, ?, ?, ?)", id("w"), u.id, -q.price, oid, `شراء ${number}`, now()));
      const settled = await settleOps(c.env, { id: oid, number, user_id: u.id, item_id: target.itemId, bundle_id: target.bundle?.id || null, publisher_id: target.publisher_id, amount: q.price, commission, gift: gift ? 1 : 0, gift_message: gift ? str(b.giftMessage, { max: 300 }) || null : null }, null);
      ops.push(...settled.ops);
      giftCode = settled.code;
    }
    await batch(c.env, ops);
    const title = (it || target.bundle).title;
    if (free) await notifyUser(c.env, c, target.publisher_id, "sale", "🎟️ استُخدم كود خصم مجاني", `${q.code} — ${title}`, "/publisher#/offers");
    else if (useWallet) await notifyUser(c.env, c, target.publisher_id, "sale", `💰 عملية بيع: «${title}»`, `${(q.price - commission).toLocaleString("ar")} ج.س صافي — دُفعت من المحفظة`, "/publisher#/earnings");
    return json({ ok: true, number, paid: paidNow, giftCode });
  });

  r.on("GET", "/api/orders/:number", async (c) => {
    const u = await requireUser(c);
    const o = await one(c.env, "SELECT o.*, COALESCE((SELECT title FROM bundles WHERE id = o.bundle_id), i.title) AS title, i.slug, i.type, i.icon_key, (SELECT code FROM gifts WHERE order_id = o.id) AS gift_code, (SELECT status FROM gifts WHERE order_id = o.id) AS gift_status FROM orders o JOIN items i ON i.id = o.item_id WHERE o.number = ? AND o.user_id = ?", c.params.number, u.id);
    if (!o) throw notFound();
    const s = await settings(c.env);
    return json({ ok: true, order: { number: o.number, amount: o.amount, currency: o.currency, status: o.status, payment_ref: o.payment_ref, created_at: o.created_at, expires_at: o.expires_at, paid_at: o.paid_at, note: o.note, title: o.title, slug: o.slug, type: o.type, icon: mediaUrl(o.icon_key), list_price: o.list_price, coupon: o.coupon_code, bundle: !!o.bundle_id, method: o.method, gift: !!o.gift, giftCode: o.gift_code, giftStatus: o.gift_status }, bank: parse(s.bank_json) });
  });

  // Bankak proof: transaction number (unique forever) + optional receipt photo.
  r.on("POST", "/api/orders/:number/proof", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const o = await one(c.env, "SELECT * FROM orders WHERE number = ? AND user_id = ?", c.params.number, u.id);
    if (!o) throw notFound();
    if (o.status !== "awaiting_payment") throw bad("لا يمكن إرسال إثبات لهذا الطلب الآن");
    if (o.expires_at < now()) throw bad("انتهت مهلة الدفع لهذا الطلب، أنشئ طلباً جديداً");
    const ref = str(b.ref, { min: 4, max: 40, name: "رقم العملية", pattern: /^[A-Za-z0-9-]+$/ }).toUpperCase();
    const payer = str(b.payerName, { min: 3, max: 80, name: "اسم المحوِّل" });
    const receipt = b.receiptKey ? ownKey(b.receiptKey, u.id, "receipts") : null;
    if (await one(c.env, "SELECT number FROM orders WHERE method = 'bankak' AND payment_ref = ?", ref)) {
      await auditNow(c.env, u.id, "order.duplicate_ref", `order:${o.id}`, { ref }, c.ip);
      await notifyStaff(c.env, c, "payment.mismatch", "محاولة استخدام رقم عملية مكرر", `${o.number} • ${ref}`, `/payments`);
      throw bad("رقم العملية هذا مستخدم سابقاً. إن كان هذا خطأً تواصل مع الدعم");
    }
    await batch(c.env, [
      stmt(c.env, "UPDATE orders SET status = 'awaiting_verification', payment_ref = ?, payer_name = ?, receipt_key = ? WHERE id = ?", ref, payer, receipt, o.id),
      audit(c.env, u.id, "order.proof", `order:${o.id}`, { ref }, c.ip),
    ]);
    await notifyStaff(c.env, c, "payment.new", `تحويل بنكك بانتظار المطابقة: ${o.amount.toLocaleString("ar")} ج.س`, `${o.number} • رقم العملية ${ref} • ${payer}`, `/payments`);
    return json({ ok: true });
  });

  r.on("POST", "/api/orders/:number/cancel", async (c) => {
    const u = await requireUser(c);
    const o = await one(c.env, "SELECT * FROM orders WHERE number = ? AND user_id = ? AND status = 'awaiting_payment'", c.params.number, u.id);
    if (!o) throw bad("لا يمكن إلغاء هذا الطلب");
    await batch(c.env, [stmt(c.env, "UPDATE orders SET status = 'cancelled' WHERE id = ?", o.id), audit(c.env, u.id, "order.cancelled", `order:${o.id}`, {}, c.ip)]);
    return json({ ok: true });
  });

  r.on("POST", "/api/orders/:number/refund", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const o = await one(c.env, "SELECT * FROM orders WHERE number = ? AND user_id = ?", c.params.number, u.id);
    if (!o || o.status !== "paid") throw bad("الاسترداد متاح للطلبات المدفوعة فقط");
    const reasons = { not_working: "لا يعمل على جهازي", not_as_described: "يختلف جوهرياً عن الوصف", damaged: "الكتاب تالف أو ناقص", duplicate: "شراء مكرر / خصم مزدوج", other: "سبب آخر" };
    if (!reasons[b.reason]) throw bad("اختر سبب الاسترداد");
    if (b.reason !== "duplicate" && now() - o.paid_at > 7 * 86400e3) throw bad("مدة طلب الاسترداد 7 أيام من الدفع (سياسة الاسترداد)");
    if (await one(c.env, "SELECT 1 FROM refunds WHERE order_id = ? AND status = 'open'", o.id)) throw bad("لديك طلب استرداد مفتوح لهذا الطلب");
    const rid = id("rf");
    await batch(c.env, [
      stmt(c.env, "INSERT INTO refunds (id, order_id, user_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?)", rid, o.id, u.id, b.reason, str(b.details, { min: 10, max: 2000, name: "التفاصيل" }), now()),
      audit(c.env, u.id, "refund.requested", `order:${o.id}`, { reason: b.reason }, c.ip),
    ]);
    await notifyStaff(c.env, c, "refund.new", `طلب استرداد: ${reasons[b.reason]}`, `${o.number} • ${o.amount.toLocaleString("ar")} ج.س`, `/refunds`);
    await notifyUser(c.env, c, o.publisher_id, "refund.opened", "طلب استرداد على أحد أعمالك", `${reasons[b.reason]} — سنراجعه ونبلغك بالقرار`, "/publisher#/earnings");
    return json({ ok: true });
  });

  // Reviews only from people who really downloaded or bought the item.
  r.on("POST", "/api/items/:id/reviews", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const it = await one(c.env, "SELECT id, publisher_id, price FROM items WHERE id = ? AND status = 'published'", c.params.id);
    if (!it) throw notFound();
    if (it.publisher_id === u.id) throw bad("لا يمكنك تقييم عملك");
    const verified = (await one(c.env, "SELECT 1 FROM entitlements WHERE user_id = ? AND item_id = ? AND revoked_at IS NULL", u.id, it.id)) || (it.price === 0 && (await one(c.env, "SELECT 1 FROM downloads WHERE user_key = ? AND item_id = ?", u.id, it.id)));
    if (!verified) throw forbidden("التقييم متاح لمن نزّل العمل أو اشتراه فقط");
    const rating = int(b.rating, { min: 1, max: 5, name: "التقييم" });
    const text = str(b.body, { max: 1500, name: "التعليق" });
    if (/https?:\/\/|www\./i.test(text)) throw bad("الروابط غير مسموحة في التقييمات");
    const old = await one(c.env, "SELECT rating FROM reviews WHERE user_id = ? AND item_id = ?", u.id, it.id);
    await batch(c.env, [
      stmt(c.env, "INSERT INTO reviews (id, user_id, item_id, rating, body, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, item_id) DO UPDATE SET rating = excluded.rating, body = excluded.body, created_at = excluded.created_at", id("rv"), u.id, it.id, rating, text, now()),
      old ? stmt(c.env, "UPDATE items SET rating_sum = rating_sum - ? + ? WHERE id = ?", old.rating, rating, it.id)
          : stmt(c.env, "UPDATE items SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?", rating, it.id),
    ]);
    return json({ ok: true });
  });

  r.on("GET", "/api/me/notifications", async (c) => {
    const u = await requireUser(c);
    const rows = await all(c.env, "SELECT id, kind, title, body, url, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50", u.id);
    return json({ ok: true, notifications: rows });
  });
  r.on("POST", "/api/me/notifications/read", async (c) => {
    const u = await requireUser(c);
    await run(c.env, "UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", now(), u.id);
    return json({ ok: true });
  });

  r.on("GET", "/api/me/tickets", async (c) => {
    const u = await requireUser(c);
    const t = await all(c.env, "SELECT * FROM tickets WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50", u.id);
    const msgs = t.length ? await all(c.env, `SELECT * FROM ticket_messages WHERE ticket_id IN (${t.map(() => "?").join(",")}) ORDER BY created_at`, ...t.map((x) => x.id)) : [];
    return json({ ok: true, tickets: t.map((x) => ({ ...x, messages: msgs.filter((m) => m.ticket_id === x.id).map((m) => ({ staff: !!m.staff, body: m.body, created_at: m.created_at })) })) });
  });
  r.on("POST", "/api/me/tickets/:id", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const t = await one(c.env, "SELECT * FROM tickets WHERE id = ? AND user_id = ?", c.params.id, u.id);
    if (!t) throw notFound();
    await batch(c.env, [
      stmt(c.env, "INSERT INTO ticket_messages (id, ticket_id, author_id, staff, body, created_at) VALUES (?, ?, ?, 0, ?, ?)", id("tm"), t.id, u.id, str(b.body, { min: 2, max: 5000, name: "الرسالة" }), now()),
      stmt(c.env, "UPDATE tickets SET status = 'open', updated_at = ? WHERE id = ?", now(), t.id),
    ]);
    await notifyStaff(c.env, c, "ticket.new", "رد جديد على تذكرة", t.subject, `/support/${t.id}`);
    return json({ ok: true });
  });

  // Web Push subscriptions (publishers, buyers and the admin phone app).
  r.on("GET", "/api/push/key", async (c) => json({ ok: true, key: (await vapid(c.env)).pub }));
  r.on("POST", "/api/push/subscribe", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const ep = str(b.endpoint, { min: 20, max: 1000, name: "endpoint" });
    if (!/^https:\/\//.test(ep)) throw bad("endpoint غير صالح");
    const host = new URL(ep).hostname;
    if (!/(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|windows\.com|notify\.windows\.com|push\.apple\.com)$/.test(host)) throw bad("خدمة إشعارات غير معروفة");
    await run(c.env, `INSERT INTO push_subs (endpoint, user_id, p256dh, auth, ua, prefs_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua`,
      ep, u.id, str(b.keys?.p256dh, { min: 20, max: 200 }), str(b.keys?.auth, { min: 8, max: 100 }), (c.request.headers.get("user-agent") || "").slice(0, 160), JSON.stringify(b.prefs || {}), now());
    return json({ ok: true });
  });
  r.on("POST", "/api/push/prefs", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const prefs = { muted: Array.isArray(b.muted) ? b.muted.slice(0, 30).map(String) : [], quiet: b.quiet && Number.isInteger(b.quiet.from) && Number.isInteger(b.quiet.to) ? { from: b.quiet.from % 24, to: b.quiet.to % 24 } : null };
    await run(c.env, "UPDATE push_subs SET prefs_json = ? WHERE user_id = ? AND endpoint = ?", JSON.stringify(prefs), u.id, String(b.endpoint || ""));
    return json({ ok: true, prefs });
  });
  r.on("POST", "/api/push/unsubscribe", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    await run(c.env, "DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?", String(b.endpoint || ""), u.id);
    return json({ ok: true });
  });
  r.on("POST", "/api/push/test", async (c) => {
    const u = await requireUser(c);
    if (!(await limit(c.env, `ptest:${u.id}`, 5, 600e3))) throw new HttpError(429, "انتظر قليلاً");
    await notifyUser(c.env, null, u.id, "push.test", "🔔 الإشعارات تعمل", "ستصلك هنا تنبيهات السوق فوراً", "/");
    const n = await one(c.env, "SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?", u.id);
    return json({ ok: true, devices: n.n });
  });

  // Small uploads (images, receipts, short videos). Body = raw file bytes.
  r.on("POST", "/api/upload", async (c) => {
    const u = await requireUser(c);
    const purpose = c.url.searchParams.get("purpose");
    const rules = { media: [10, "image"], video: [50, "video"], kyc: [12, "image"], receipt: [8, "image"], logo: [4, "image"] }[purpose];
    if (!rules) throw bad("نوع الرفع غير معروف");
    if (!(await limit(c.env, `up:${u.id}`, 120, 3600e3))) throw new HttpError(429, "رفع كثير، حاول لاحقاً");
    const len = Number(c.request.headers.get("content-length") || 0);
    if (!len || len > rules[0] * 1048576) throw bad(`الحد الأقصى ${rules[0]} م.ب`);
    const bytes = new Uint8Array(await c.request.arrayBuffer());
    if (bytes.length > rules[0] * 1048576) throw bad(`الحد الأقصى ${rules[0]} م.ب`);
    const kind = rules[1] === "video" ? sniffVideo(bytes) : sniffImage(bytes);
    if (!kind) throw bad(rules[1] === "video" ? "الفيديو يجب أن يكون MP4" : "الصورة يجب أن تكون PNG أو JPG أو WebP حقيقية");
    const prefix = { media: "media", video: "media", logo: "media", kyc: "kyc", receipt: "receipts" }[purpose];
    const key = `${prefix}/${u.id}/${id()}.${kind.ext}`;
    await c.env.FILES.put(key, bytes, { httpMetadata: { contentType: kind.type }, customMetadata: { by: u.id, purpose } });
    return json({ ok: true, key, url: prefix === "media" ? mediaUrl(key) : null });
  });
}
