// Publisher portal: store profile, identity (KYC) and payout verification,
// drafts, chunked uploads, submission, earnings and payouts.
import { one, all, run, now, limit, settings, audit, batch, stmt, parse, auditNow, normalizeAr } from "../lib/db.js";
import { json, body, str, bad, notFound, HttpError, int, forbidden } from "../lib/http.js";
import { requireUser, isStaff } from "../lib/auth.js";
import { id, digits, sha256, verifyTotp, token } from "../lib/crypto.js";
import { notifyStaff, notifyUser } from "../lib/notify.js";
import { ownKey, mediaUrl } from "../lib/files.js";
import { scanVersion } from "../scan/pipeline.js";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED = /(albushra|bushra|google|android|apple|samsung|huawei|facebook|meta|whatsapp|telegram|sudanapp|admin|support|official|بشرى|البشرى|جوجل|واتساب)/i;
const PART = 10 * 1024 * 1024;

async function pubOf(c) {
  const u = await requireUser(c);
  const p = await one(c.env, "SELECT * FROM publishers WHERE user_id = ?", u.id);
  return { u, p };
}
async function myVersion(c, vid) {
  const { u, p } = await pubOf(c);
  const v = await one(c.env, "SELECT v.*, i.publisher_id, i.type, i.status AS item_status, i.title AS item_title, i.slug AS item_slug FROM versions v JOIN items i ON i.id = v.item_id WHERE v.id = ?", vid);
  if (!v || v.publisher_id !== u.id) throw notFound();
  return { u, p, v };
}
const editable = (v) => ["draft", "changes_requested"].includes(v.stage);

export function publisherRoutes(r) {
  // ---- API tokens for automated publishing (created and revoked from the web only)
  r.on("GET", "/api/publisher/tokens", async (c) => {
    const { u } = await pubOf(c);
    if (u.via_token) throw forbidden();
    const rows = await all(c.env, "SELECT id, name, prefix, created_at, expires_at, last_used_at, last_ip, revoked_at FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC LIMIT 20", u.id);
    return json({ ok: true, tokens: rows });
  });
  r.on("POST", "/api/publisher/tokens", async (c) => {
    const { u, p } = await pubOf(c);
    if (u.via_token) throw forbidden();
    if (!p || p.level < 2 || p.status !== "verified") throw forbidden("مفاتيح النشر الآلي للمتاجر الموثّقة فقط");
    const b = await body(c.request);
    const row = await one(c.env, "SELECT totp_secret, totp_enabled FROM users WHERE id = ?", u.id);
    if (!row.totp_enabled || !(await verifyTotp(row.totp_secret, b.code))) throw bad("رمز التحقق بخطوتين غير صحيح");
    const active = await one(c.env, "SELECT COUNT(*) AS n FROM api_tokens WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?", u.id, now());
    if (active.n >= 5) throw bad("لديك 5 مفاتيح فعّالة. ألغِ أحدها أولاً");
    const name = str(b.name, { min: 2, max: 60, name: "اسم المفتاح" });
    const days = [30, 90, 180, 365].includes(Number(b.days)) ? Number(b.days) : 90;
    const raw = "bmk_" + token(32);
    const tid = id("k");
    await batch(c.env, [
      stmt(c.env, "INSERT INTO api_tokens (id, user_id, name, token_hash, prefix, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)", tid, u.id, name, await sha256(raw), raw.slice(0, 10), now(), now() + days * 86400e3),
      audit(c.env, u.id, "token.created", `token:${tid}`, { name, days }, c.ip),
    ]);
    await notifyUser(c.env, c, u.id, "security.token", "أُنشئ مفتاح نشر آلي لمتجرك", `«${name}» — إن لم تكن أنت فألغِه فوراً من ملف المتجر وغيّر كلمة المرور`, "/publisher#/store", { email: u.email });
    return json({ ok: true, token: raw, id: tid, expires_at: now() + days * 86400e3 });
  });
  r.on("POST", "/api/publisher/tokens/:id/revoke", async (c) => {
    const { u } = await pubOf(c);
    if (u.via_token) throw forbidden();
    await batch(c.env, [stmt(c.env, "UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL", now(), c.params.id, u.id), audit(c.env, u.id, "token.revoked", `token:${c.params.id}`, {}, c.ip)]);
    return json({ ok: true });
  });

  r.on("GET", "/api/publisher/overview", async (c) => {
    const { u, p } = await pubOf(c);
    const kyc = await all(c.env, "SELECT id, kind, status, reason, created_at, decided_at, challenge FROM kyc_cases WHERE user_id = ? ORDER BY created_at DESC LIMIT 10", u.id);
    const s = await settings(c.env);
    const items = p ? await all(c.env, `SELECT i.id, i.slug, i.type, i.title, i.status, i.price, i.downloads, i.rating_sum, i.rating_count, i.icon_key, i.prereg_status, i.prereg_count, i.published_at,
        (SELECT json_object('id', v.id, 'stage', v.stage, 'risk', v.risk, 'seq', v.seq, 'submitted_at', v.submitted_at) FROM versions v WHERE v.item_id = i.id ORDER BY v.seq DESC LIMIT 1) AS latest
        FROM items i WHERE i.publisher_id = ? ORDER BY i.updated_at DESC`, u.id) : [];
    return json({
      ok: true, user: { email_verified: !!u.email_verified, totp_enabled: !!u.totp_enabled, name: u.name },
      publisher: p && { ...p, payout_json: undefined, payout: p.payout_json ? maskPayout(parse(p.payout_json)) : null, logo: mediaUrl(p.logo_key) },
      kyc, commission: Number(s.commission_pct), holdDays: Number(s.hold_days), minPayout: Number(s.min_payout),
      items: items.map((i) => ({ ...i, icon: mediaUrl(i.icon_key), latest: parse(i.latest, null) })),
    });
  });

  r.on("POST", "/api/publisher/profile", async (c) => {
    const { u, p } = await pubOf(c);
    const b = await body(c.request);
    const storeName = str(b.storeName, { min: 2, max: 60, name: "اسم المتجر" });
    const slug = str(b.slug, { min: 3, max: 40, name: "رابط المتجر", pattern: SLUG }).toLowerCase();
    const bio = str(b.bio, { max: 1000, name: "النبذة" });
    const website = b.website ? str(b.website, { max: 200, name: "الموقع", pattern: /^https:\/\/[^\s]+$/ }) : null;
    const logo = b.logoKey ? ownKey(b.logoKey, u.id, "media") : p?.logo_key || null;
    const wa = b.whatsapp !== undefined ? whatsapp(b.whatsapp) : p?.whatsapp || null;
    const tg = b.telegram !== undefined ? telegram(b.telegram) : p?.telegram || null;
    if (!wa) throw bad("رقم واتساب بالصيغة الدولية مطلوب، مثل +249912345678");
    const taken = await one(c.env, "SELECT user_id FROM publishers WHERE slug = ? AND user_id != ?", slug, u.id);
    if (taken) throw bad("رابط المتجر مستخدم، اختر غيره");
    const flagged = RESERVED.test(storeName) || RESERVED.test(slug);
    if (p && p.level >= 2 && (p.store_name !== storeName || p.slug !== slug)) throw bad("تغيير اسم/رابط متجر موثّق يتم عبر الدعم (حماية من الانتحال)");
    if (p) await run(c.env, "UPDATE publishers SET store_name = ?, slug = ?, bio = ?, website = ?, logo_key = ?, whatsapp = ?, telegram = ? WHERE user_id = ?", storeName, slug, bio, website, logo, wa, tg, u.id);
    else {
      await run(c.env, "INSERT INTO publishers (user_id, store_name, slug, bio, website, logo_key, whatsapp, telegram, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", u.id, storeName, slug, bio, website, logo, wa, tg, now());
      if (u.role === "user") await run(c.env, "UPDATE users SET role = 'publisher' WHERE id = ?", u.id);
    }
    await auditNow(c.env, u.id, "publisher.profile", `publisher:${u.id}`, { storeName, slug, flagged }, c.ip);
    return json({ ok: true, flagged });
  });

  // ---- Level 2: identity. Step 1 issues a random code for the live selfie.
  r.on("POST", "/api/publisher/kyc/start", async (c) => {
    const { u, p } = await pubOf(c);
    if (!p) throw bad("أنشئ ملف المتجر أولاً");
    if (!u.email_verified) throw bad("أكّد بريدك أولاً");
    if (!u.totp_enabled) throw bad("فعّل التحقق بخطوتين أولاً (حماية أرباحك وحسابك)");
    if (await one(c.env, "SELECT 1 FROM kyc_cases WHERE user_id = ? AND kind = 'identity' AND status = 'pending'", u.id)) throw bad("لديك طلب توثيق قيد المراجعة");
    const rejected = await one(c.env, "SELECT COUNT(*) AS n FROM kyc_cases WHERE user_id = ? AND kind = 'identity' AND status = 'rejected'", u.id);
    if (rejected.n >= 3) throw forbidden("تجاوزت عدد محاولات التوثيق. تواصل مع الدعم للاستئناف");
    const existing = await one(c.env, "SELECT id, challenge FROM kyc_cases WHERE user_id = ? AND kind = 'identity' AND status = 'draft'", u.id);
    if (existing) return json({ ok: true, caseId: existing.id, challenge: existing.challenge });
    const cid = id("k");
    const challenge = `${digits(3)}-${digits(3)}`;
    await run(c.env, "INSERT INTO kyc_cases (id, user_id, kind, challenge, status, created_at) VALUES (?, ?, 'identity', ?, 'draft', ?)", cid, u.id, challenge, now());
    return json({ ok: true, caseId: cid, challenge });
  });

  r.on("POST", "/api/publisher/kyc/submit", async (c) => {
    const { u, p } = await pubOf(c);
    const b = await body(c.request);
    const k = await one(c.env, "SELECT * FROM kyc_cases WHERE id = ? AND user_id = ? AND status = 'draft'", String(b.caseId || ""), u.id);
    if (!k) throw bad("ابدأ التوثيق من جديد");
    const legal = str(b.legalName, { min: 6, max: 120, name: "الاسم القانوني الكامل" });
    const birth = str(b.birthDate, { min: 10, max: 10, name: "تاريخ الميلاد", pattern: /^\d{4}-\d{2}-\d{2}$/ });
    const age = (Date.now() - Date.parse(birth)) / (365.25 * 86400e3);
    if (!(age >= 18 && age < 110)) throw bad("النشر متاح لمن بلغ 18 سنة. القاصر يحتاج وليّاً موثّقاً عبر الدعم");
    const docType = ["passport", "national_id", "residence"].includes(b.docType) ? b.docType : null;
    if (!docType) throw bad("اختر نوع الوثيقة");
    const docNo = str(b.docNumber, { min: 5, max: 30, name: "رقم الوثيقة" }).replace(/[\s-]/g, "").toUpperCase();
    const docExpiry = str(b.docExpiry, { min: 10, max: 10, name: "تاريخ انتهاء الوثيقة", pattern: /^\d{4}-\d{2}-\d{2}$/ });
    if (Date.parse(docExpiry) < Date.now()) throw bad("الوثيقة منتهية الصلاحية");
    const front = ownKey(b.frontKey, u.id, "kyc");
    const selfie = ownKey(b.selfieKey, u.id, "kyc");
    const back = docType === "passport" ? null : ownKey(b.backKey, u.id, "kyc");
    const docHash = await sha256(`${docType}:${docNo}`);
    if (await one(c.env, "SELECT 1 FROM blocklist WHERE kind = 'identity' AND value = ?", docHash)) {
      await auditNow(c.env, u.id, "kyc.blocked_identity", `user:${u.id}`, {}, c.ip);
      throw forbidden("لا يمكن قبول هذه الوثيقة. تواصل مع الدعم");
    }
    const dup = await one(c.env, "SELECT user_id FROM kyc_cases WHERE doc_hash = ? AND user_id != ? AND status = 'approved' LIMIT 1", docHash, u.id);
    const data = {
      legalName: legal, birthDate: birth, country: str(b.country, { min: 2, max: 60, name: "بلد الإقامة" }), city: str(b.city, { min: 2, max: 60, name: "المدينة" }),
      address: str(b.address, { min: 4, max: 200, name: "العنوان" }),
      whatsapp: whatsapp(b.whatsapp), telegram: telegram(b.telegram),
      docExpiry, duplicateOf: dup ? dup.user_id : null, storeName: p.store_name, declarations: !!b.declare,
    };
    data.phone = data.whatsapp;
    if (!b.declare) throw bad("يجب الإقرار بصحة البيانات وقبول اتفاقية الناشر");
    // Payout method in the same request (skipped only by publishers who will publish free works for now).
    const files = [front, back, selfie].filter(Boolean);
    const labels = docType === "passport" ? ["صفحة الجواز", "السيلفي الحي"] : ["وجه الوثيقة", "ظهر الوثيقة", "السيلفي الحي"];
    if (!b.skipPayout) {
      const method = ["bankak", "bank", "wallet"].includes(b.payoutMethod) ? b.payoutMethod : null;
      if (!method) throw bad("اختر وسيلة استلام الأرباح، أو اختر «سأنشر مجاناً الآن»");
      const holder = str(b.payoutHolder, { min: 6, max: 120, name: "اسم صاحب الحساب" });
      const account = str(b.payoutAccount, { min: 5, max: 40, name: "رقم الحساب", pattern: /^[A-Za-z0-9 -]+$/ }).replace(/\s/g, "");
      const proof = ownKey(b.payoutProofKey, u.id, "kyc");
      const accHash = await sha256(`payout:${account}`);
      if (await one(c.env, "SELECT 1 FROM blocklist WHERE kind = 'payout' AND value = ?", accHash)) throw forbidden("وسيلة الاستلام هذه محظورة");
      data.payout = { method, holder, account, bankName: str(b.payoutBank, { max: 80 }), nameMatch: normalizeAr(holder) === normalizeAr(legal), accHash };
      files.push(proof);
      labels.push("إثبات ملكية حساب الاستلام");
    }
    data.fileLabels = labels;
    await batch(c.env, [
      stmt(c.env, "UPDATE kyc_cases SET status = 'pending', doc_type = ?, doc_last4 = ?, doc_hash = ?, data_json = ?, files_json = ?, created_at = ? WHERE id = ?",
        docType, docNo.slice(-4), docHash, JSON.stringify(data), JSON.stringify(files), now(), k.id),
      stmt(c.env, "UPDATE publishers SET legal_name = ?, birth_date = ?, country = ?, city = ?, whatsapp = ?, telegram = ?, status = 'pending' WHERE user_id = ?", legal, birth, data.country, data.city, data.whatsapp, data.telegram, u.id),
      stmt(c.env, "UPDATE users SET phone = ? WHERE id = ?", data.phone, u.id),
      audit(c.env, u.id, "kyc.submitted", `kyc:${k.id}`, { docType, dup: !!dup, payout: !!data.payout }, c.ip),
    ]);
    await notifyStaff(c.env, c, "kyc.new", `طلب توثيق ناشر: ${p.store_name}`, `${legal} • ${data.country}${data.payout ? " • مع وسيلة الاستلام" : ""}${data.payout && !data.payout.nameMatch ? " • ⚠️ اسم الحساب لا يطابق الهوية" : ""}${dup ? " • ⚠️ وثيقة مستخدمة في حساب آخر" : ""}`, `/kyc/${k.id}`);
    return json({ ok: true });
  });

  // ---- Level 3: payout account in the same legal name.
  r.on("POST", "/api/publisher/payout-method", async (c) => {
    const { u, p } = await pubOf(c);
    const b = await body(c.request);
    if (!p || p.level < 2) throw bad("وثّق هويتك أولاً (المستوى 2)");
    if (await one(c.env, "SELECT 1 FROM kyc_cases WHERE user_id = ? AND kind = 'identity' AND status = 'pending'", u.id)) throw bad("طلب توثيقك قيد المراجعة؛ وسيلة الاستلام تُراجع معه");
    if (!(await verifyTotp((await one(c.env, "SELECT totp_secret FROM users WHERE id = ?", u.id)).totp_secret, b.code))) throw bad("رمز التحقق بخطوتين غير صحيح");
    if (await one(c.env, "SELECT 1 FROM kyc_cases WHERE user_id = ? AND kind = 'payout' AND status = 'pending'", u.id)) throw bad("لديك طلب وسيلة استلام قيد المراجعة");
    const method = ["bankak", "bank", "wallet"].includes(b.method) ? b.method : null;
    if (!method) throw bad("اختر وسيلة الاستلام");
    const holder = str(b.holder, { min: 6, max: 120, name: "اسم صاحب الحساب" });
    const account = str(b.account, { min: 5, max: 40, name: "رقم الحساب", pattern: /^[A-Za-z0-9 -]+$/ }).replace(/\s/g, "");
    const proof = ownKey(b.proofKey, u.id, "kyc");
    const nameMatch = normalizeAr(holder) === normalizeAr(p.legal_name || "");
    const accHash = await sha256(`payout:${account}`);
    if (await one(c.env, "SELECT 1 FROM blocklist WHERE kind = 'payout' AND value = ?", accHash)) throw forbidden("وسيلة الاستلام هذه محظورة");
    const cid = id("k");
    await batch(c.env, [
      stmt(c.env, "INSERT INTO kyc_cases (id, user_id, kind, doc_hash, data_json, files_json, status, created_at) VALUES (?, ?, 'payout', ?, ?, ?, 'pending', ?)",
        cid, u.id, accHash, JSON.stringify({ method, holder, account, bankName: str(b.bankName, { max: 80 }), nameMatch, legalName: p.legal_name, company: !!b.company }), JSON.stringify([proof]), now()),
      audit(c.env, u.id, "kyc.payout_submitted", `kyc:${cid}`, { method, nameMatch }, c.ip),
    ]);
    await notifyStaff(c.env, c, "kyc.new", `وسيلة استلام أموال: ${p.store_name}`, `${holder}${nameMatch ? "" : " • ⚠️ الاسم لا يطابق الهوية"}`, `/kyc/${cid}`);
    await notifyUser(c.env, c, u.id, "security.payout_change", "طلب تغيير وسيلة استلام الأموال", "إن لم تكن أنت، غيّر كلمة المرور فوراً وتواصل مع الدعم", "/publisher#/earnings", { email: u.email });
    return json({ ok: true, nameMatch });
  });

  // ---- Items and versions
  r.on("POST", "/api/publisher/items", async (c) => {
    const { u, p } = await pubOf(c);
    if (!p) throw bad("أنشئ ملف المتجر أولاً");
    const b = await body(c.request);
    const type = ["app", "game", "book"].includes(b.type) ? b.type : null;
    if (!type) throw bad("اختر نوع المحتوى");
    const cat = await one(c.env, "SELECT slug FROM categories WHERE slug = ? AND type = ?", String(b.category || ""), type);
    if (!cat) throw bad("اختر فئة صحيحة لنوع المحتوى");
    const title = str(b.title, { min: 2, max: 120, name: "الاسم" });
    const count = await one(c.env, "SELECT COUNT(*) AS n FROM items WHERE publisher_id = ? AND status IN ('draft','in_review')", u.id);
    if (count.n >= 10) throw bad("لديك 10 مسودات/طلبات مفتوحة. أكمل بعضها أولاً");
    const iid = id("i");
    const slug = await uniqueSlug(c.env, b.slug || title, iid);
    const vid = id("v");
    await batch(c.env, [
      stmt(c.env, "INSERT INTO items (id, publisher_id, type, slug, title, category, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)", iid, u.id, type, slug, title, cat.slug, now(), now()),
      stmt(c.env, "INSERT INTO versions (id, item_id, seq, meta_json, stage, created_at) VALUES (?, ?, 1, ?, 'draft', ?)", vid, iid, JSON.stringify({ title, category: cat.slug, price: 0 }), now()),
      audit(c.env, u.id, "item.created", `item:${iid}`, { type, title }, c.ip),
    ]);
    return json({ ok: true, itemId: iid, versionId: vid, slug });
  });

  r.on("POST", "/api/publisher/items/:id/versions", async (c) => {
    const { u } = await pubOf(c);
    const it = await one(c.env, "SELECT * FROM items WHERE id = ? AND publisher_id = ?", c.params.id, u.id);
    if (!it) throw notFound();
    if (it.status === "removed") throw forbidden("هذا العمل أُزيل ولا يقبل تحديثات");
    const open = await one(c.env, "SELECT id FROM versions WHERE item_id = ? AND stage IN ('draft','scanning','human_review','changes_requested')", it.id);
    if (open) return json({ ok: true, versionId: open.id, existing: true });
    const last = await one(c.env, "SELECT * FROM versions WHERE item_id = ? ORDER BY seq DESC LIMIT 1", it.id);
    const vid = id("v");
    const media = await all(c.env, "SELECT kind, key FROM media WHERE item_id = ? ORDER BY sort", it.id);
    const meta = {
      title: it.title, category: it.category, summary: it.summary, description: it.description, price: it.price, age: it.age_rating,
      disclosures: parse(it.disclosures_json), book: parse(it.book_json), video: it.video_url, icon: it.icon_key, shots: media.filter((m) => m.kind === "shot").map((m) => m.key),
    };
    await run(c.env, "INSERT INTO versions (id, item_id, seq, meta_json, ownership_json, stage, created_at) VALUES (?, ?, ?, ?, ?, 'draft', ?)", vid, it.id, (last?.seq || 0) + 1, JSON.stringify(meta), last?.ownership_json || "{}", now());
    return json({ ok: true, versionId: vid });
  });

  r.on("GET", "/api/publisher/versions/:vid", async (c) => {
    const { v } = await myVersion(c, c.params.vid);
    const meta = parse(v.meta_json);
    const scan = parse(v.scan_json);
    const item = await one(c.env, "SELECT package_name, cert_sha256 FROM items WHERE id = ?", v.item_id);
    return json({
      ok: true,
      version: {
        id: v.id, itemId: v.item_id, seq: v.seq, type: v.type, stage: v.stage, risk: v.risk, itemTitle: v.item_title, itemSlug: v.item_slug, itemStatus: v.item_status,
        file: v.file_key ? { name: v.file_name, size: v.size, sha256: v.sha256 } : null, versionName: v.version_name, versionCode: v.version_code,
        package: v.package_name, cert: v.cert_sha256, lockedPackage: item.package_name, lockedCert: item.cert_sha256,
        meta: { ...meta, iconUrl: mediaUrl(meta.icon), shotUrls: (meta.shots || []).map(mediaUrl) }, releaseNotes: v.release_notes, ownership: parse(v.ownership_json),
        findings: (scan.findings || []).filter((f) => f.code !== "av_off"), permissions: parse(v.permissions_json, []),
        reason: v.decision_reason, submittedAt: v.submitted_at, decidedAt: v.decided_at, publishedAt: v.published_at,
        timeline: await all(c.env, "SELECT action, created_at, details FROM audit_log WHERE target = ? ORDER BY id", `version:${v.id}`),
      },
    });
  });

  r.on("PUT", "/api/publisher/versions/:vid", async (c) => {
    const { u, p, v } = await myVersion(c, c.params.vid);
    if (!editable(v)) throw bad("لا يمكن تعديل إصدار قيد المراجعة أو منتهٍ");
    const b = await body(c.request, 200_000);
    const meta = parse(v.meta_json);
    const m = b.meta || {};
    const next = { ...meta };
    if (m.title !== undefined) next.title = str(m.title, { min: 2, max: 120, name: "الاسم" });
    if (m.summary !== undefined) next.summary = str(m.summary, { max: 160, name: "الوصف المختصر" });
    if (m.description !== undefined) next.description = str(m.description, { max: 10000, name: "الوصف الكامل" });
    if (m.category !== undefined) {
      if (!(await one(c.env, "SELECT 1 FROM categories WHERE slug = ? AND type = ?", m.category, v.type))) throw bad("فئة غير صحيحة");
      next.category = m.category;
    }
    if (m.price !== undefined) {
      next.price = int(m.price, { min: 0, max: 5_000_000, name: "السعر" });
      if (next.price > 0 && (!p || p.level < 3)) throw bad("البيع المدفوع يتطلب توثيق وسيلة استلام الأموال (المستوى 3). انشره مجاناً أو وثّق أولاً");
      if (next.price > 0 && next.price < 200) throw bad("أقل سعر 200 ج.س");
    }
    if (m.age !== undefined) next.age = ["4+", "9+", "13+", "18+"].includes(m.age) ? m.age : "4+";
    if (m.disclosures !== undefined) next.disclosures = { ads: !!m.disclosures.ads, iap: !!m.disclosures.iap, internet: !!m.disclosures.internet, account: !!m.disclosures.account, data: str(m.disclosures.data, { max: 500 }) };
    if (m.book !== undefined) next.book = { author: str(m.book.author, { max: 120, name: "المؤلف" }), publisher: str(m.book.publisher, { max: 120 }), year: str(m.book.year, { max: 4, pattern: /^\d{0,4}$/ }), isbn: str(m.book.isbn, { max: 20, pattern: /^[\dXx-]*$/ }), pages: m.book.pages ? int(m.book.pages, { min: 1, max: 20000, name: "عدد الصفحات" }) : null, language: str(m.book.language, { max: 30 }), edition: str(m.book.edition, { max: 120 }), source: str(m.book.source, { max: 300 }) };
    if (m.video !== undefined) next.video = m.video ? youtubeId(m.video) : null;
    if (m.icon !== undefined) next.icon = m.icon ? (m.icon === meta.icon ? meta.icon : ownKey(m.icon, u.id, "media")) : null;
    if (m.shots !== undefined) {
      if (!Array.isArray(m.shots) || m.shots.length > 8) throw bad("حتى 8 صور");
      next.shots = m.shots.map((k) => ((meta.shots || []).includes(k) ? k : ownKey(k, u.id, "media")));
    }
    const notes = b.releaseNotes !== undefined ? str(b.releaseNotes, { max: 1500, name: "ملاحظات الإصدار" }) : v.release_notes;
    let own = parse(v.ownership_json);
    if (b.ownership) {
      const o = b.ownership;
      own = {
        playUrl: o.playUrl ? str(o.playUrl, { max: 300, pattern: /^https:\/\/play\.google\.com\/store\/apps\/details\?id=[\w.]+/ , name: "رابط Google Play" }) : "",
        repoUrl: o.repoUrl ? str(o.repoUrl, { max: 300, pattern: /^https:\/\/(github\.com|gitlab\.com|bitbucket\.org)\//, name: "رابط المستودع" }) : "",
        siteUrl: o.siteUrl ? str(o.siteUrl, { max: 300, pattern: /^https:\/\//, name: "الموقع الرسمي" }) : "",
        rights: ["author", "contract", "translation", "public_domain", "own_app", "licensed"].includes(o.rights) ? o.rights : "",
        note: str(o.note, { max: 3000, name: "شرح الملكية" }),
        assets: str(o.assets, { max: 1000, name: "تراخيص الأصول" }),
        proofKeys: Array.isArray(o.proofKeys) ? o.proofKeys.slice(0, 5).map((k) => ownKey(k, u.id, "kyc")) : [],
      };
    }
    await run(c.env, "UPDATE versions SET meta_json = ?, release_notes = ?, ownership_json = ? WHERE id = ?", JSON.stringify(next), notes, JSON.stringify(own), v.id);
    if (v.item_status === "draft" && next.title) await run(c.env, "UPDATE items SET title = ?, category = ?, updated_at = ? WHERE id = ?", next.title, next.category, now(), v.item_id);
    return json({ ok: true });
  });

  // ---- Chunked, resumable upload of the APK / PDF straight into quarantine.
  r.on("POST", "/api/publisher/versions/:vid/upload", async (c) => {
    const { u, v } = await myVersion(c, c.params.vid);
    if (!editable(v)) throw bad("لا يمكن رفع ملف لهذا الإصدار الآن");
    const b = await body(c.request);
    const s = await settings(c.env);
    const isBook = v.type === "book";
    const name = str(b.fileName, { min: 3, max: 120, name: "اسم الملف" });
    if (isBook ? !/\.(pdf|mp3)$/i.test(name) : !/\.apk$/i.test(name)) throw bad(isBook ? "الكتاب يجب أن يكون PDF، أو MP3 للكتاب الصوتي" : "التطبيق يجب أن يكون APK");
    const audio = isBook && /\.mp3$/i.test(name);
    const size = int(b.size, { min: 1024, max: (isBook ? Number(s.max_book_mb) : Number(s.max_apk_mb)) * 1048576, name: "حجم الملف" });
    const key = `quarantine/${v.item_id}/${v.id}/${audio ? "book.mp3" : isBook ? "book.pdf" : "app.apk"}`;
    const mp = await c.env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: isBook ? "application/pdf" : "application/vnd.android.package-archive" }, customMetadata: { by: u.id, version: v.id, name } });
    const sid = id("up");
    await run(c.env, "INSERT INTO upload_sessions (id, user_id, key, upload_id, purpose, file_name, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", sid, u.id, key, mp.uploadId, `version:${v.id}`, name, size, now());
    return json({ ok: true, uploadId: sid, partSize: PART, parts: Math.ceil(size / PART) });
  });
  r.on("PUT", "/api/publisher/uploads/:sid/:n", async (c) => {
    const u = await requireUser(c);
    const s = await one(c.env, "SELECT * FROM upload_sessions WHERE id = ? AND user_id = ? AND done = 0", c.params.sid, u.id);
    if (!s) throw notFound("جلسة الرفع غير موجودة");
    const n = int(c.params.n, { min: 1, max: 10000, name: "رقم الجزء" });
    const total = Math.ceil(s.size / PART);
    if (n > total) throw bad("رقم جزء غير صحيح");
    const expected = n < total ? PART : s.size - PART * (total - 1);
    const len = Number(c.request.headers.get("content-length") || 0);
    if (len !== expected) throw bad(`حجم الجزء ${n} غير صحيح`);
    const mp = c.env.FILES.resumeMultipartUpload(s.key, s.upload_id);
    const part = await mp.uploadPart(n, c.request.body);
    const parts = parse(s.parts_json, []).filter((p) => p.partNumber !== n);
    parts.push({ partNumber: n, etag: part.etag });
    await run(c.env, "UPDATE upload_sessions SET parts_json = ? WHERE id = ?", JSON.stringify(parts), s.id);
    return json({ ok: true, done: parts.length, total });
  });
  r.on("GET", "/api/publisher/uploads/:sid", async (c) => {
    const u = await requireUser(c);
    const s = await one(c.env, "SELECT * FROM upload_sessions WHERE id = ? AND user_id = ?", c.params.sid, u.id);
    if (!s) throw notFound();
    return json({ ok: true, have: parse(s.parts_json, []).map((p) => p.partNumber), total: Math.ceil(s.size / PART), done: !!s.done });
  });
  r.on("POST", "/api/publisher/uploads/:sid/complete", async (c) => {
    const u = await requireUser(c);
    const s = await one(c.env, "SELECT * FROM upload_sessions WHERE id = ? AND user_id = ? AND done = 0", c.params.sid, u.id);
    if (!s) throw notFound();
    const parts = parse(s.parts_json, []).sort((a, b) => a.partNumber - b.partNumber);
    if (parts.length !== Math.ceil(s.size / PART)) throw bad("لم تكتمل كل أجزاء الملف بعد");
    await c.env.FILES.resumeMultipartUpload(s.key, s.upload_id).complete(parts);
    const vid = s.purpose.slice("version:".length);
    await batch(c.env, [
      stmt(c.env, "UPDATE upload_sessions SET done = 1 WHERE id = ?", s.id),
      stmt(c.env, "UPDATE versions SET file_key = ?, file_name = ?, size = ?, sha256 = NULL, risk = NULL, scan_json = '{}' WHERE id = ?", s.key, s.file_name, s.size, vid),
      audit(c.env, u.id, "version.file_uploaded", `version:${vid}`, { name: s.file_name, size: s.size }, c.ip),
    ]);
    return json({ ok: true });
  });

  r.on("POST", "/api/publisher/versions/:vid/submit", async (c) => {
    const { u, p, v } = await myVersion(c, c.params.vid);
    if (!editable(v)) throw bad("هذا الإصدار ليس مسودة");
    if (!p || p.level < 2 || p.status !== "verified") throw forbidden("لا يُقبل أي عمل قبل توثيق هوية صاحب المتجر (المستوى 2)");
    if (!u.totp_enabled) throw forbidden("فعّل التحقق بخطوتين قبل النشر");
    const b = await body(c.request);
    const meta = parse(v.meta_json);
    const own = parse(v.ownership_json);
    const missing = [];
    if (!v.file_key) missing.push(v.type === "book" ? "ملف الكتاب PDF" : "ملف APK");
    if (!meta.title) missing.push("الاسم");
    if (!meta.description || meta.description.length < 10) missing.push("الوصف الكامل (10 أحرف على الأقل)");
    if (!meta.icon) missing.push(v.type === "book" ? "الغلاف" : "الأيقونة");
    if (v.type !== "book" && (meta.shots || []).length < 2) missing.push("لقطتا شاشة حقيقيتان على الأقل");
    if (v.type === "book" && !meta.book?.author) missing.push("اسم المؤلف");
    if (v.type !== "book" && !(own.playUrl || own.repoUrl || own.siteUrl || (own.note && own.note.length >= 30))) missing.push("دليل ملكية واحد على الأقل");
    if (v.type === "book" && (!own.rights || !own.note || own.note.length < 20)) missing.push("نوع حق النشر وشرحه");
    if (meta.price > 0 && p.level < 3) missing.push("توثيق وسيلة الاستلام للبيع المدفوع");
    if (missing.length) throw bad("أكمل قبل الإرسال: " + missing.join("، "), { missing });
    if (!b.declare) throw bad("يجب الإقرار القانوني قبل الإرسال");
    // New publishers: first two works get a deeper review; cap open submissions.
    const pending = await one(c.env, "SELECT COUNT(*) AS n FROM versions v JOIN items i ON i.id = v.item_id WHERE i.publisher_id = ? AND v.stage IN ('scanning','human_review')", u.id);
    const maxOpen = Number((await settings(c.env)).max_open_reviews || 10);
    if (pending.n >= maxOpen) throw bad(`لديك ${maxOpen} أعمال في المراجعة. انتظر القرار قبل إرسال المزيد`);
    const approvedCount = await one(c.env, "SELECT COUNT(*) AS n FROM versions v JOIN items i ON i.id = v.item_id WHERE i.publisher_id = ? AND v.stage IN ('approved','superseded')", u.id);
    const declaration = {
      text: "أقرّ بمسؤوليتي الكاملة، وأنني أملك أو أرخّص كل الحقوق اللازمة للتوزيع والبيع على سوق بشرى، وأن المحتوى لا ينتهك حقوق غيري ولا يحتوي برمجيات ضارة، وأقبل الإزالة الفورية وحجز الأرباح عند ثبوت الانتهاك وأتحمل التعويض عن أي مطالبة.",
      at: now(), ip: c.ip, ua: (c.request.headers.get("user-agent") || "").slice(0, 160), newPublisher: approvedCount.n < 2,
    };
    await batch(c.env, [
      stmt(c.env, "UPDATE versions SET stage = 'scanning', submitted_at = ?, declaration_json = ?, decision_reason = NULL, claimed_by = NULL WHERE id = ?", now(), JSON.stringify(declaration), v.id),
      stmt(c.env, "UPDATE items SET status = CASE WHEN status = 'draft' THEN 'in_review' ELSE status END, updated_at = ? WHERE id = ?", now(), v.item_id),
      audit(c.env, u.id, "version.submitted", `version:${v.id}`, { seq: v.seq, via: u.via_token ? `api:${u.via_token}` : "web" }, c.ip),
    ]);
    c.waitUntil(scanVersion(c.env, c, v.id));
    return json({ ok: true });
  });

  r.on("POST", "/api/publisher/versions/:vid/withdraw", async (c) => {
    const { u, v } = await myVersion(c, c.params.vid);
    if (!["human_review", "scanning", "changes_requested"].includes(v.stage)) throw bad("لا يمكن سحب هذا الإصدار");
    await batch(c.env, [
      stmt(c.env, "UPDATE versions SET stage = 'draft', claimed_by = NULL WHERE id = ?", v.id),
      stmt(c.env, "UPDATE items SET status = CASE WHEN published_at IS NULL THEN (CASE WHEN prereg_status = 'approved' THEN 'coming_soon' ELSE 'draft' END) ELSE status END WHERE id = ?", v.item_id),
      audit(c.env, u.id, "version.withdrawn", `version:${v.id}`, {}, c.ip),
    ]);
    return json({ ok: true });
  });

  // ---- Money
  r.on("GET", "/api/publisher/earnings", async (c) => {
    const { u, p } = await pubOf(c);
    if (!p) throw bad("لا يوجد متجر");
    const t = now();
    const bal = await one(c.env, `SELECT COALESCE(SUM(amount),0) AS total, COALESCE(SUM(CASE WHEN available_at <= ? THEN amount ELSE 0 END),0) AS available FROM ledger WHERE publisher_id = ?`, t, u.id);
    const open = await one(c.env, "SELECT COALESCE(SUM(amount),0) AS n FROM payouts WHERE publisher_id = ? AND status IN ('requested','approved_once','approved')", u.id);
    const ledger = await all(c.env, "SELECT l.*, o.number FROM ledger l LEFT JOIN orders o ON o.id = l.order_id WHERE l.publisher_id = ? ORDER BY l.created_at DESC LIMIT 200", u.id);
    const payouts = await all(c.env, "SELECT id, amount, status, paid_ref, reason, created_at, decided_at FROM payouts WHERE publisher_id = ? ORDER BY created_at DESC LIMIT 50", u.id);
    const monthly = await all(c.env, `SELECT strftime('%Y-%m', paid_at / 1000, 'unixepoch') AS m, COUNT(*) AS n, SUM(amount) AS gross, SUM(amount - commission) AS net FROM orders WHERE publisher_id = ? AND status = 'paid' GROUP BY m ORDER BY m DESC LIMIT 12`, u.id);
    const s = await settings(c.env);
    const cool = p.payout_changed_at && t - p.payout_changed_at < 7 * 86400e3 ? p.payout_changed_at + 7 * 86400e3 : null;
    return json({ ok: true, total: bal.total, available: Math.max(0, bal.available), pending: bal.total - bal.available, inPayout: open.n, ledger, payouts, monthly, minPayout: Number(s.min_payout), level: p.level, payout: p.payout_json ? maskPayout(parse(p.payout_json)) : null, coolingUntil: cool });
  });

  r.on("POST", "/api/publisher/payouts", async (c) => {
    const { u, p } = await pubOf(c);
    const b = await body(c.request);
    if (!p || p.level < 3 || !p.payout_json) throw forbidden("السحب يتطلب توثيق وسيلة الاستلام (المستوى 3)");
    if (p.status !== "verified") throw forbidden("المتجر غير نشط");
    const row = await one(c.env, "SELECT totp_secret FROM users WHERE id = ?", u.id);
    if (!(await verifyTotp(row.totp_secret, b.code))) throw bad("رمز التحقق بخطوتين غير صحيح");
    if (p.payout_changed_at && now() - p.payout_changed_at < 7 * 86400e3) throw bad("السحب مجمّد 7 أيام بعد تغيير وسيلة الاستلام (حماية لك)");
    const s = await settings(c.env);
    const amount = int(b.amount, { min: Number(s.min_payout), max: 100_000_000, name: "المبلغ" });
    const bal = await one(c.env, "SELECT COALESCE(SUM(CASE WHEN available_at <= ? THEN amount ELSE 0 END),0) AS available FROM ledger WHERE publisher_id = ?", now(), u.id);
    const open = await one(c.env, "SELECT COUNT(*) AS n FROM payouts WHERE publisher_id = ? AND status IN ('requested','approved_once','approved')", u.id);
    if (open.n) throw bad("لديك طلب سحب مفتوح");
    if (amount > bal.available) throw bad("المبلغ أكبر من رصيدك القابل للسحب");
    const pid = id("p");
    await batch(c.env, [
      stmt(c.env, "INSERT INTO payouts (id, publisher_id, amount, method_json, created_at) VALUES (?, ?, ?, ?, ?)", pid, u.id, amount, p.payout_json, now()),
      // Reserve the money right away so it cannot be requested twice.
      stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, payout_id, available_at, note, created_at) VALUES (?, ?, 'payout', ?, ?, ?, ?, ?)", id("l"), u.id, -amount, pid, now(), "طلب سحب", now()),
      audit(c.env, u.id, "payout.requested", `payout:${pid}`, { amount }, c.ip),
    ]);
    const twoPeople = amount > Number(s.four_eyes_above);
    await notifyStaff(c.env, c, "payout.new", `طلب سحب ${amount.toLocaleString("ar")} ج.س`, `${p.store_name}${twoPeople ? " • يحتاج موافقة شخصين" : ""}`, `/payouts`);
    return json({ ok: true });
  });
}

// WhatsApp is required (international format); Telegram is optional.
function whatsapp(v) {
  const s = String(v || "").replace(/[\s()-]/g, "").replace(/^00/, "+");
  if (!/^\+?[1-9]\d{7,14}$/.test(s)) throw bad("رقم واتساب بالصيغة الدولية مطلوب، مثل +249912345678");
  return s.startsWith("+") ? s : "+" + s;
}
function telegram(v) {
  const s = String(v || "").trim().replace(/^https?:\/\/t\.me\//i, "").replace(/^@/, "");
  if (!s) return null;
  if (!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(s)) throw bad("معرّف تلجرام غير صالح (5–32 حرفاً إنجليزياً أو أرقاماً أو _)");
  return "@" + s;
}

function maskPayout(m) {
  return m && { method: m.method, holder: m.holder, account: m.account ? "••••" + String(m.account).slice(-4) : null, bankName: m.bankName };
}
function youtubeId(u) {
  const m = String(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{11})/);
  if (!m) throw bad("رابط يوتيوب غير صالح");
  return m[1];
}
async function uniqueSlug(env, base, iid) {
  let s = String(base).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  if (s.length < 3) s = "item-" + iid.slice(-6);
  let cand = s, n = 2;
  while (await one(env, "SELECT 1 FROM items WHERE slug = ?", cand)) cand = `${s}-${n++}`;
  return cand;
}
