// Wallet (Bankak top-ups, instant purchases, instant refunds), gifts (a work bought for
// someone else, or a credit gift card), printable invoices and monthly publisher
// statements, and automatic monthly payout requests.
import { one, all, run, now, limit, settings, audit, batch, stmt, parse, normalizeAr } from "../lib/db.js";
import { json, html, body, str, bad, notFound, HttpError, int, forbidden, esc, redirect } from "../lib/http.js";
import { requireUser, requireStaff } from "../lib/auth.js";
import { id, digits, randomBytes } from "../lib/crypto.js";
import { notifyStaff, notifyUser } from "../lib/notify.js";
import { ownKey, mediaUrl } from "../lib/files.js";
import { grantStmts } from "./engage.js";

const DAY = 86400e3;
const ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function giftCode() {
  const b = randomBytes(12);
  let s = "";
  for (let i = 0; i < 12; i++) s += ABC[b[i] % ABC.length] + (i % 4 === 3 && i < 11 ? "-" : "");
  return s;
}
export async function walletBalance(env, userId) {
  return (await one(env, "SELECT COALESCE(SUM(amount), 0) AS n FROM wallet_tx WHERE user_id = ?", userId)).n;
}
const sdg = (n) => `${Number(n || 0).toLocaleString("ar-EG")} ج.س`;

/**
 * Statements that settle a paid order: entitlements for the buyer (or a gift code for a
 * gift), and the publisher's ledger lines. Shared by Bankak confirmation, wallet payment
 * and free coupons.
 */
export async function settleOps(env, o, actorId, { method } = {}) {
  const s = await settings(env);
  const t = now(), avail = t + Number(s.hold_days) * DAY;
  const ops = [stmt(env, "UPDATE orders SET status = 'paid', paid_at = ?, verified_by = COALESCE(?, verified_by)" + (method ? ", method = ?" : "") + " WHERE id = ?", ...[t, actorId || null, ...(method ? [method] : []), o.id])];
  let code = null;
  if (o.gift) {
    code = giftCode();
    const from = await one(env, "SELECT name FROM users WHERE id = ?", o.user_id);
    ops.push(stmt(env, "INSERT INTO gifts (code, kind, item_id, bundle_id, order_id, from_user, from_name, message, created_at) VALUES (?, 'item', ?, ?, ?, ?, ?, ?, ?)",
      code, o.bundle_id ? null : o.item_id, o.bundle_id || null, o.id, o.user_id, from ? from.name : null, o.gift_message || null, t));
  } else {
    ops.push(...grantStmts(env, o, o.bundle_id ? (await all(env, "SELECT item_id FROM bundle_items WHERE bundle_id = ?", o.bundle_id)).map((x) => x.item_id) : [o.item_id]));
  }
  if (o.amount > 0) ops.push(
    stmt(env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'sale', ?, ?, ?, ?, ?)", id("l"), o.publisher_id, o.amount, o.id, avail, o.number, t),
    stmt(env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'commission', ?, ?, ?, ?, ?)", id("l"), o.publisher_id, -o.commission, o.id, avail, `عمولة ${s.commission_pct}%`, t),
  );
  return { ops, code };
}

export function walletRoutes(r) {
  r.on("GET", "/api/me/wallet", async (c) => {
    const u = await requireUser(c);
    const s = await settings(c.env);
    const tx = await all(c.env, "SELECT id, kind, amount, order_id, topup_id, gift_code, note, created_at FROM wallet_tx WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", u.id);
    const topups = await all(c.env, "SELECT number, amount, gift, status, created_at, paid_at FROM topups WHERE user_id = ? AND status IN ('awaiting_payment','awaiting_verification','needs_review') ORDER BY created_at DESC", u.id);
    const gifts = await all(c.env, `SELECT g.code, g.kind, g.amount, g.status, g.created_at, g.claimed_at, COALESCE(i.title, b.title) AS title FROM gifts g
      LEFT JOIN items i ON i.id = g.item_id LEFT JOIN bundles b ON b.id = g.bundle_id WHERE g.from_user = ? ORDER BY g.created_at DESC LIMIT 50`, u.id);
    return json({ ok: true, balance: await walletBalance(c.env, u.id), tx, topups, gifts, min: Number(s.wallet_min_topup || 500), max: Number(s.wallet_max_balance || 500000) });
  });

  // Top up (or buy a credit gift card) by Bankak transfer; finance confirms like an order.
  r.on("POST", "/api/wallet/topups", async (c) => {
    const u = await requireUser(c);
    if (!u.email_verified) throw new HttpError(403, "أكّد بريدك الإلكتروني أولاً", { verifyEmail: true });
    if (u.kids_age) throw forbidden("الشحن غير متاح في وضع الأطفال");
    const b = await body(c.request);
    const s = await settings(c.env);
    const min = Number(s.wallet_min_topup || 500), max = Number(s.wallet_max_balance || 500000);
    const amount = int(b.amount, { min, max, name: "المبلغ" });
    const gift = !!b.gift;
    if (!gift && (await walletBalance(c.env, u.id)) + amount > max) throw bad(`الحد الأعلى لرصيد المحفظة ${sdg(max)}`);
    if (!(await limit(c.env, `topup:${u.id}`, 6, 3600e3))) throw new HttpError(429, "طلبات كثيرة، حاول لاحقاً");
    const tid = id("t"), number = `BT-${new Date().toISOString().slice(2, 7).replace("-", "")}-${digits(5)}`;
    await batch(c.env, [
      stmt(c.env, "INSERT INTO topups (id, number, user_id, amount, gift, gift_message, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, 'awaiting_payment', ?, ?)",
        tid, number, u.id, amount, gift ? 1 : 0, gift ? str(b.message, { max: 300 }) || null : null, now(), now() + Number(s.order_ttl_hours) * 3600e3),
      audit(c.env, u.id, "topup.created", `topup:${tid}`, { amount, gift }, c.ip),
    ]);
    return json({ ok: true, number });
  });
  r.on("GET", "/api/wallet/topups/:number", async (c) => {
    const u = await requireUser(c);
    const t = await one(c.env, "SELECT * FROM topups WHERE number = ? AND user_id = ?", c.params.number, u.id);
    if (!t) throw notFound();
    const gift = t.gift && t.status === "paid" ? await one(c.env, "SELECT code, status FROM gifts WHERE topup_id = ?", t.id) : null;
    return json({ ok: true, topup: { number: t.number, amount: t.amount, gift: !!t.gift, status: t.status, payment_ref: t.payment_ref, note: t.note, created_at: t.created_at, expires_at: t.expires_at, paid_at: t.paid_at, giftCode: gift ? gift.code : null, giftStatus: gift ? gift.status : null }, bank: parse((await settings(c.env)).bank_json) });
  });
  r.on("POST", "/api/wallet/topups/:number/proof", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const t = await one(c.env, "SELECT * FROM topups WHERE number = ? AND user_id = ?", c.params.number, u.id);
    if (!t) throw notFound();
    if (t.status !== "awaiting_payment") throw bad("لا يمكن إرسال إثبات الآن");
    if (t.expires_at < now()) throw bad("انتهت المهلة، أنشئ طلب شحن جديداً");
    const ref = str(b.ref, { min: 4, max: 40, name: "رقم العملية", pattern: /^[A-Za-z0-9-]+$/ }).toUpperCase();
    const payer = str(b.payerName, { min: 3, max: 80, name: "اسم المحوِّل" });
    const receipt = b.receiptKey ? ownKey(b.receiptKey, u.id, "receipts") : null;
    if ((await one(c.env, "SELECT 1 FROM orders WHERE payment_ref = ?", ref)) || (await one(c.env, "SELECT 1 FROM topups WHERE payment_ref = ?", ref))) {
      await notifyStaff(c.env, c, "payment.mismatch", "محاولة استخدام رقم عملية مكرر (شحن محفظة)", `${t.number} • ${ref}`, "/topups");
      throw bad("رقم العملية هذا مستخدم سابقاً. إن كان هذا خطأً تواصل مع الدعم");
    }
    await batch(c.env, [
      stmt(c.env, "UPDATE topups SET status = 'awaiting_verification', payment_ref = ?, payer_name = ?, receipt_key = ? WHERE id = ?", ref, payer, receipt, t.id),
      audit(c.env, u.id, "topup.proof", `topup:${t.id}`, { ref }, c.ip),
    ]);
    await notifyStaff(c.env, c, "payment.new", `شحن محفظة بانتظار المطابقة: ${t.amount.toLocaleString("ar")} ج.س`, `${t.number} • ${ref} • ${payer}`, "/topups");
    return json({ ok: true });
  });
  r.on("POST", "/api/wallet/topups/:number/cancel", async (c) => {
    const u = await requireUser(c);
    await run(c.env, "UPDATE topups SET status = 'cancelled', note = 'ألغاه المستخدم' WHERE number = ? AND user_id = ? AND status = 'awaiting_payment'", c.params.number, u.id);
    return json({ ok: true });
  });

  // ---------------------------------------------------------------- gifts
  r.on("GET", "/api/gifts/:code", async (c) => {
    if (!(await limit(c.env, `giftlook:${c.ip}`, 60, 3600e3))) throw new HttpError(429, "محاولات كثيرة");
    const g = await giftView(c.env, c.params.code);
    if (!g) throw notFound("رمز الهدية غير صحيح");
    return json({ ok: true, gift: g });
  });
  r.on("POST", "/api/gifts/:code/claim", async (c) => {
    const u = await requireUser(c);
    if (!(await limit(c.env, `giftclaim:${u.id}`, 20, 3600e3))) throw new HttpError(429, "محاولات كثيرة");
    const code = normCode(c.params.code);
    const g = await one(c.env, "SELECT * FROM gifts WHERE code = ?", code);
    if (!g) throw notFound("رمز الهدية غير صحيح");
    if (g.status !== "active") throw bad(g.status === "claimed" ? "استُلمت هذه الهدية من قبل" : "هذه الهدية لم تعد صالحة");
    if (g.from_user === u.id) throw bad("لا يمكنك استلام هديتك بنفسك — أرسل الرابط لصاحبها");
    const t = now();
    const ops = [stmt(c.env, "UPDATE gifts SET status = 'claimed', claimed_by = ?, claimed_at = ? WHERE code = ? AND status = 'active'", u.id, t, code)];
    let url = "/account/library";
    if (g.kind === "credit") {
      const s = await settings(c.env);
      if ((await walletBalance(c.env, u.id)) + g.amount > Number(s.wallet_max_balance || 500000)) throw bad("رصيد محفظتك قريب من الحد الأعلى، استخدم جزءاً منه أولاً");
      ops.push(stmt(c.env, "INSERT INTO wallet_tx (id, user_id, kind, amount, gift_code, note, created_at) VALUES (?, ?, 'gift_card', ?, ?, ?, ?)", id("w"), u.id, g.amount, code, g.from_name ? `بطاقة هدية من ${g.from_name}` : "بطاقة هدية", t));
      url = "/account/wallet";
    } else {
      const items = g.bundle_id ? (await all(c.env, "SELECT item_id FROM bundle_items WHERE bundle_id = ?", g.bundle_id)).map((x) => x.item_id) : [g.item_id];
      ops.push(...grantStmts(c.env, { user_id: u.id, id: g.order_id }, items));
    }
    ops.push(audit(c.env, u.id, "gift.claimed", `gift:${code}`, { kind: g.kind }, c.ip));
    await batch(c.env, ops);
    await notifyUser(c.env, c, g.from_user, "gift.claimed", "🎁 استُلمت هديتك", `استلم ${u.name} هديتك. شكراً لكرمك`, "/account/wallet");
    return json({ ok: true, url });
  });

  // Printable invoice for a paid order.
  r.on("GET", "/account/orders/:n/invoice", async (c) => {
    const u = await requireUser(c).catch(() => null);
    if (!u) return redirect(`/login?next=${encodeURIComponent(c.url.pathname)}`);
    const o = await one(c.env, `SELECT o.*, COALESCE((SELECT title FROM bundles WHERE id = o.bundle_id), i.title) AS title, p.store_name, us.name AS buyer, us.email
      FROM orders o JOIN items i ON i.id = o.item_id JOIN publishers p ON p.user_id = o.publisher_id JOIN users us ON us.id = o.user_id WHERE o.number = ? AND o.user_id = ?`, c.params.n, u.id);
    if (!o || !["paid", "refunded"].includes(o.status)) throw notFound("لا توجد فاتورة لهذا الطلب");
    const rows = [
      ["رقم الفاتورة", o.number], ["التاريخ", new Date(o.paid_at).toLocaleDateString("ar-EG", { dateStyle: "long", timeZone: "Africa/Khartoum" })],
      ["المشتري", `${o.buyer} — ${o.email}`], ["البائع (الناشر)", o.store_name], ["العمل", o.title + (o.gift ? " (هدية)" : "")],
      ["طريقة الدفع", { bankak: "تحويل بنكك", wallet: "رصيد المحفظة", coupon: "كود خصم" }[o.method] || o.method],
      ...(o.list_price && o.list_price !== o.amount ? [["السعر قبل الخصم", sdg(o.list_price)], ["كود الخصم", o.coupon_code || "—"]] : []),
      ["الإجمالي المدفوع", sdg(o.amount)], ...(o.status === "refunded" ? [["الحالة", "مسترد"]] : []),
    ];
    return html(printable(`فاتورة ${o.number}`, `<h1>فاتورة شراء</h1><p class="sub">سوق بشرى الرقمي — منصة من البشرى للتكنولوجيا</p>
      <table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>
      <p class="fine">الأسعار بالجنيه السوداني وشاملة كل الرسوم. هذه الفاتورة صادرة إلكترونياً ولا تحتاج توقيعاً.</p>`));
  });

  // Monthly statement for a publisher (printable / save as PDF from the browser).
  r.on("GET", "/publisher/statement", async (c) => {
    const u = await requireUser(c).catch(() => null);
    if (!u) return redirect(`/login?next=${encodeURIComponent(c.url.pathname + c.url.search)}`);
    const p = await one(c.env, "SELECT * FROM publishers WHERE user_id = ?", u.id);
    if (!p) throw notFound();
    const m = /^\d{4}-\d{2}$/.test(c.url.searchParams.get("month") || "") ? c.url.searchParams.get("month") : new Date().toISOString().slice(0, 7);
    const from = Date.parse(`${m}-01T00:00:00+02:00`), to = Date.parse(new Date(new Date(from).setUTCMonth(new Date(from).getUTCMonth() + 1)).toISOString());
    const open = (await one(c.env, "SELECT COALESCE(SUM(amount),0) AS n FROM ledger WHERE publisher_id = ? AND created_at < ?", u.id, from)).n;
    const lines = await all(c.env, "SELECT kind, amount, note, created_at FROM ledger WHERE publisher_id = ? AND created_at >= ? AND created_at < ? ORDER BY created_at", u.id, from, to);
    const KIND = { sale: "بيع", commission: "عمولة المنصة", refund: "استرداد", refund_commission: "إرجاع عمولة", payout: "سحب", payout_reversal: "إلغاء سحب", adjust: "تسوية" };
    const sum = (k) => lines.filter((l) => k.includes(l.kind)).reduce((a, l) => a + l.amount, 0);
    const close = open + lines.reduce((a, l) => a + l.amount, 0);
    return html(printable(`كشف ${m} — ${p.store_name}`, `<h1>كشف حساب شهري</h1><p class="sub">${esc(p.store_name)} • ${esc(m)} • سوق بشرى الرقمي</p>
      <div class="kp"><div><small>الرصيد الافتتاحي</small><b>${sdg(open)}</b></div><div><small>المبيعات</small><b>${sdg(sum(["sale"]))}</b></div><div><small>العمولة</small><b>${sdg(sum(["commission", "refund_commission"]))}</b></div><div><small>الاسترداد</small><b>${sdg(sum(["refund"]))}</b></div><div><small>السحوبات</small><b>${sdg(sum(["payout", "payout_reversal"]))}</b></div><div><small>الرصيد الختامي</small><b>${sdg(close)}</b></div></div>
      <table><tr><th>التاريخ</th><th>البيان</th><th>المرجع</th><th>المبلغ</th></tr>${lines.map((l) => `<tr><td>${new Date(l.created_at).toLocaleDateString("ar-EG", { timeZone: "Africa/Khartoum" })}</td><td>${KIND[l.kind] || l.kind}</td><td>${esc(l.note || "")}</td><td class="${l.amount < 0 ? "neg" : ""}">${sdg(l.amount)}</td></tr>`).join("") || '<tr><td colspan="4">لا حركات في هذا الشهر</td></tr>'}</table>
      <p class="fine">المبالغ بالجنيه السوداني. كل بيع يبقى معلّقاً ${esc((await settings(c.env)).hold_days)} يوماً قبل أن يصبح قابلاً للسحب.</p>`));
  });
  r.on("POST", "/api/publisher/auto-payout", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const p = await one(c.env, "SELECT level FROM publishers WHERE user_id = ?", u.id);
    if (!p || p.level < 3) throw forbidden("السحب التلقائي للبائعين الموثّقين مالياً");
    await batch(c.env, [stmt(c.env, "UPDATE publishers SET auto_payout = ? WHERE user_id = ?", b.on ? 1 : 0, u.id), audit(c.env, u.id, "payout.auto", `publisher:${u.id}`, { on: !!b.on }, c.ip)]);
    return json({ ok: true, on: !!b.on });
  });
}

export function walletAdminRoutes(r) {
  r.on("GET", "/api/admin/topups", async (c) => {
    await requireStaff(c, "finance");
    const status = c.url.searchParams.get("status") || "awaiting_verification";
    const rows = await all(c.env, `SELECT t.*, u.name AS buyer, u.email FROM topups t JOIN users u ON u.id = t.user_id WHERE t.status = ? ORDER BY t.created_at ASC LIMIT 200`, status);
    return json({ ok: true, items: rows.map((t) => ({ id: t.id, number: t.number, amount: t.amount, gift: !!t.gift, status: t.status, ref: t.payment_ref, payer: t.payer_name, buyer: t.buyer, created_at: t.created_at, note: t.note, receipt: t.receipt_key ? `/api/admin/topups/${t.id}/receipt` : null, ocr: parse(t.ocr_json, null), nameMatch: normalizeAr(t.payer_name || "") === normalizeAr(t.buyer || "") })) });
  });
  r.on("GET", "/api/admin/topups/:id/receipt", async (c) => {
    await requireStaff(c, "finance");
    const t = await one(c.env, "SELECT receipt_key FROM topups WHERE id = ?", c.params.id);
    if (!t || !t.receipt_key) throw notFound();
    const obj = await c.env.FILES.get(t.receipt_key);
    if (!obj) throw notFound();
    return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType || "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } });
  });
  r.on("POST", "/api/admin/topups/:id/ocr", async (c) => {
    const u = await requireStaff(c, "finance");
    const b = await body(c.request, 50_000);
    const t = await one(c.env, "SELECT id, amount, payment_ref FROM topups WHERE id = ?", c.params.id);
    if (!t) throw notFound();
    const res = await compareReceipt(c.env, b, t.payment_ref, t.amount, { topupId: t.id });
    await batch(c.env, [stmt(c.env, "UPDATE topups SET ocr_json = ? WHERE id = ?", JSON.stringify({ ...res, at: now(), by: u.id }), t.id), audit(c.env, u.id, "topup.ocr", `topup:${t.id}`, { refMatch: res.refMatch, amountMatch: res.amountMatch, dup: res.dup }, c.ip)]);
    return json({ ok: true, ocr: res });
  });
  r.on("POST", "/api/admin/topups/:id/decide", async (c) => {
    const u = await requireStaff(c, "finance");
    const b = await body(c.request);
    const t = await one(c.env, "SELECT * FROM topups WHERE id = ?", c.params.id);
    if (!t || !["awaiting_verification", "needs_review"].includes(t.status)) throw bad("ليس بانتظار المطابقة");
    if (t.user_id === u.id) throw forbidden("لا تعتمد شحناً لنفسك");
    if (b.decision === "confirm") {
      const received = int(b.received ?? t.amount, { min: 0, name: "المبلغ المستلم" });
      if (received !== t.amount) {
        await batch(c.env, [stmt(c.env, "UPDATE topups SET status = 'needs_review', note = ? WHERE id = ?", `المبلغ المستلم ${received} بدل ${t.amount}`, t.id), audit(c.env, u.id, "topup.mismatch", `topup:${t.id}`, { received }, c.ip)]);
        return json({ ok: true, mismatch: true });
      }
      const ops = [stmt(c.env, "UPDATE topups SET status = 'paid', paid_at = ?, verified_by = ? WHERE id = ?", now(), u.id, t.id), audit(c.env, u.id, "topup.confirmed", `topup:${t.id}`, { amount: t.amount, ref: t.payment_ref }, c.ip)];
      let code = null;
      if (t.gift) {
        code = giftCode();
        const from = await one(c.env, "SELECT name FROM users WHERE id = ?", t.user_id);
        ops.push(stmt(c.env, "INSERT INTO gifts (code, kind, amount, topup_id, from_user, from_name, message, created_at) VALUES (?, 'credit', ?, ?, ?, ?, ?, ?)", code, t.amount, t.id, t.user_id, from?.name || null, t.gift_message, now()));
      } else ops.push(stmt(c.env, "INSERT INTO wallet_tx (id, user_id, kind, amount, topup_id, note, created_at) VALUES (?, ?, 'topup', ?, ?, ?, ?)", id("w"), t.user_id, t.amount, t.id, `شحن ${t.number}`, now()));
      await batch(c.env, ops);
      await notifyUser(c.env, c, t.user_id, "wallet.topup", t.gift ? "🎁 بطاقة الهدية جاهزة" : "✅ شُحنت محفظتك", t.gift ? "افتح الطلب وشارك رابط البطاقة مع من تحب" : `أضفنا ${t.amount.toLocaleString("ar")} ج.س لرصيدك`, t.gift ? `/account/topups/${t.number}` : "/account/wallet");
      return json({ ok: true, code });
    }
    if (b.decision === "reject") {
      const reason = str(b.reason, { min: 10, max: 500, name: "السبب" });
      const s = await settings(c.env);
      await batch(c.env, [stmt(c.env, "UPDATE topups SET status = 'awaiting_payment', payment_ref = NULL, note = ?, expires_at = ? WHERE id = ?", reason, now() + Number(s.order_ttl_hours) * 3600e3, t.id), audit(c.env, u.id, "topup.rejected", `topup:${t.id}`, { reason }, c.ip)]);
      await notifyUser(c.env, c, t.user_id, "payment.rejected", "لم نتمكن من تأكيد تحويل الشحن", reason, `/account/topups/${t.number}`);
      return json({ ok: true });
    }
    throw bad("قرار غير معروف");
  });
}

// Receipt reading results (OCR in the admin's browser) compared with what the payer typed.
export async function compareReceipt(env, b, paymentRef, amount, { orderId = null, topupId = null } = {}) {
  const digitsOf = (s) => String(s || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
  const refs = [...new Set((Array.isArray(b.refs) ? b.refs : []).map(digitsOf).filter((x) => x.length >= 6 && x.length <= 24))].slice(0, 8);
  const amounts = [...new Set((Array.isArray(b.amounts) ? b.amounts : []).map(Number).filter((x) => Number.isFinite(x) && x > 0 && x < 1e9))].slice(0, 8);
  const want = digitsOf(paymentRef);
  const refMatch = !!want && refs.some((r) => r === want || (r.length >= 8 && (r.includes(want) || want.includes(r))));
  const amountMatch = amounts.includes(amount);
  let dup = null;
  for (const r of refs) {
    const o = await one(env, "SELECT number FROM orders WHERE id != ? AND payment_ref IS NOT NULL AND REPLACE(REPLACE(payment_ref, ' ', ''), '-', '') LIKE ?", orderId || "", `%${r}%`);
    const t = o ? null : await one(env, "SELECT number FROM topups WHERE id != ? AND payment_ref IS NOT NULL AND REPLACE(REPLACE(payment_ref, ' ', ''), '-', '') LIKE ?", topupId || "", `%${r}%`);
    if (o || t) { dup = (o || t).number; break; }
  }
  return { refs, amounts, refMatch, amountMatch, dup, confidence: Math.round(Number(b.confidence) || 0) };
}

const normCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/(.{4})(?=.)/g, "$1-");
export async function giftView(env, codeIn) {
  const code = normCode(codeIn);
  const g = await one(env, `SELECT g.*, COALESCE(i.title, b.title) AS title, i.slug, i.type, i.icon_key, b.slug AS bslug FROM gifts g
    LEFT JOIN items i ON i.id = g.item_id LEFT JOIN bundles b ON b.id = g.bundle_id WHERE g.code = ?`, code);
  if (!g) return null;
  return { code, kind: g.kind, amount: g.amount, title: g.title, icon: mediaUrl(g.icon_key), url: g.slug ? `/${g.type}/${g.slug}` : g.bslug ? `/bundle/${g.bslug}` : null, from: g.from_name, message: g.message, status: g.status };
}

// Monthly payout requests for publishers who turned it on (cron, first days of the month).
export async function autoPayouts(env, ctx) {
  const d = new Date(Date.now() + 2 * 3600e3);
  if (d.getUTCDate() > 3) return;
  const month = d.toISOString().slice(0, 7);
  const s = await settings(env);
  const pubs = await all(env, "SELECT * FROM publishers WHERE auto_payout = 1 AND level >= 3 AND status = 'verified' AND payout_json IS NOT NULL LIMIT 200");
  for (const p of pubs) {
    if (!(await limit(env, `autopay:${p.user_id}:${month}`, 1, 40 * DAY))) continue;
    const bal = await one(env, "SELECT COALESCE(SUM(CASE WHEN available_at <= ? THEN amount ELSE 0 END),0) AS available FROM ledger WHERE publisher_id = ?", now(), p.user_id);
    const open = await one(env, "SELECT COALESCE(SUM(amount),0) AS n, COUNT(*) AS c FROM payouts WHERE publisher_id = ? AND status IN ('requested','approved_once','approved')", p.user_id);
    const amount = bal.available - open.n;
    if (open.c > 0 || amount < Number(s.min_payout)) continue;
    const pid = id("p");
    await batch(env, [
      stmt(env, "INSERT INTO payouts (id, publisher_id, amount, method_json, created_at) VALUES (?, ?, ?, ?, ?)", pid, p.user_id, amount, p.payout_json, now()),
      stmt(env, "INSERT INTO audit_log (actor_id, action, target, details, created_at) VALUES (NULL, 'payout.auto_requested', ?, ?, ?)", `payout:${pid}`, JSON.stringify({ amount, month }), now()),
    ]);
    await notifyUser(env, ctx, p.user_id, "payout.auto", "طلب سحب شهري تلقائي", `${amount.toLocaleString("ar")} ج.س في طريقها إليك بعد المراجعة`, "/publisher#/earnings");
    await notifyStaff(env, ctx, "payout.new", `طلب سحب تلقائي ${amount.toLocaleString("ar")} ج.س`, p.store_name, "/payouts");
  }
}

function printable(title, inner) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex">
<link rel="stylesheet" href="/assets/print.css"></head><body><main class="sheet"><header class="ph2"><img src="/assets/brand/mark-96.webp" alt="" width="44" height="44"><span><b>سوق بشرى الرقمي</b><small>store.albushra.app</small></span>
<button type="button" class="noprint" data-print>طباعة / حفظ PDF</button></header>${inner}</main><script src="/assets/print.js"></script></body></html>`;
}
