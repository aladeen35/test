// Admin API. Every decision needs a reason and lands in the append-only
// audit log. Roles are separated: content, identity and money.
import { one, all, run, now, settings, setSetting, audit, batch, stmt, parse, auditNow, normalizeAr, limit } from "../lib/db.js";
import { grantStmts, afterPublish } from "./engage.js";
import { json, body, str, bad, notFound, HttpError, int, forbidden } from "../lib/http.js";
import { requireStaff, CAN, ROLE_AR, STAFF_ROLES } from "../lib/auth.js";
import { id } from "../lib/crypto.js";
import { notifyStaff, notifyUser, STAFF_EVENTS } from "../lib/notify.js";
import { mediaUrl } from "../lib/files.js";
import { scanVersion } from "../scan/pipeline.js";

const DAY = 86400e3;
const H = 3600e3;
const reasonOf = (b, min = 5) => str(b.reason, { min, max: 2000, name: "السبب" });

// What a reviewer must tick before approving (stages 3 and 4 of the pipeline).
export const CHECKLIST = {
  app: [
    ["matches", "الوصف والصور مطابقة فعلياً للتطبيق"],
    ["installs", "ثُبّت على جهاز اختبار معزول ويفتح ويعمل"],
    ["perms", "الأذونات مبررة بوظيفة التطبيق"],
    ["behavior", "لا استهلاك مريب للبيانات/البطارية ولا سلوك خفي"],
    ["content", "لا محتوى ممنوع (قرصنة، قمار، احتيال، كراهية...)"],
    ["disclosure", "الإفصاح عن الإعلانات والمشتريات والإنترنت صحيح"],
    ["age", "التصنيف العمري والفئة صحيحان"],
    ["ownership", "دليل الملكية مقنع"],
  ],
  book: [
    ["complete", "الصفحات كاملة والفهرس سليم وجودة النص جيدة"],
    ["cover", "الغلاف والبيانات مطابقة للكتاب"],
    ["rights", "حق النشر/الترجمة/التحقيق مثبت"],
    ["content", "لا محتوى ممنوع أو مضلل"],
    ["accuracy", "النصوص الدينية (إن وُجدت) دقيقة ومصدرها مبيّن"],
    ["category", "الفئة والتصنيف العمري صحيحان"],
  ],
};
CHECKLIST.game = CHECKLIST.app;

export function adminRoutes(r) {
  r.on("GET", "/api/admin/me", async (c) => {
    const u = await requireStaff(c);
    const areas = Object.entries(CAN).filter(([, roles]) => roles.includes(u.role)).map(([a]) => a);
    return json({ ok: true, user: { id: u.id, name: u.name, email: u.email, role: u.role, role_ar: ROLE_AR[u.role] }, areas, events: STAFF_EVENTS, market: c.env.MARKET_ORIGIN || "https://store.albushra.app" });
  });

  r.on("GET", "/api/admin/badges", async (c) => {
    await requireStaff(c);
    return json({ ok: true, ...(await badges(c.env)) });
  });

  r.on("GET", "/api/admin/overview", async (c) => {
    await requireStaff(c, "overview");
    const days = Math.min(Math.max(Number(c.url.searchParams.get("days")) || 30, 1), 365);
    return json({ ok: true, ...(await overview(c.env, days)) });
  });

  r.on("GET", "/api/admin/feed", async (c) => {
    const u = await requireStaff(c);
    const rows = await all(c.env, "SELECT id, kind, title, body, url, created_at FROM notifications WHERE user_id IS NULL AND (',' || roles || ',') LIKE ? ORDER BY created_at DESC LIMIT 60", `%,${u.role},%`);
    return json({ ok: true, feed: rows });
  });

  // ------------------------------------------------------------ reviews
  r.on("GET", "/api/admin/reviews", async (c) => {
    await requireStaff(c, "content");
    const stage = c.url.searchParams.get("stage") || "human_review";
    const s = await settings(c.env);
    const rows = await all(c.env, `SELECT v.id, v.seq, v.stage, v.risk, v.size, v.submitted_at, v.decided_at, v.claimed_by, v.version_name, v.meta_json, v.decision_reason,
        i.id AS item_id, i.title, i.type, i.status AS item_status, i.published_at, p.store_name, p.user_id AS publisher_id, cu.name AS claimed_name,
        (SELECT COUNT(*) FROM versions x JOIN items y ON y.id = x.item_id WHERE y.publisher_id = i.publisher_id AND x.stage IN ('approved','superseded')) AS pub_approved
        FROM versions v JOIN items i ON i.id = v.item_id JOIN publishers p ON p.user_id = i.publisher_id LEFT JOIN users cu ON cu.id = v.claimed_by
        WHERE v.stage = ? ORDER BY CASE v.risk WHEN 'red' THEN 0 WHEN 'yellow' THEN 1 ELSE 2 END, v.submitted_at ASC LIMIT 200`, stage);
    const sla = Number(s.review_sla_hours) * H;
    return json({
      ok: true, sla_hours: Number(s.review_sla_hours),
      items: rows.map((v) => {
        const m = parse(v.meta_json);
        return { id: v.id, seq: v.seq, stage: v.stage, risk: v.risk, size: v.size, submitted_at: v.submitted_at, decided_at: v.decided_at, due_at: v.submitted_at + sla,
          claimed_by: v.claimed_by, claimed_name: v.claimed_name, version: v.version_name, title: m.title || v.title, type: v.type, icon: mediaUrl(m.icon), price: m.price || 0,
          store: v.store_name, update: !!v.published_at, newPublisher: v.pub_approved < 2, reason: v.decision_reason };
      }),
    });
  });

  r.on("GET", "/api/admin/reviews/:vid", async (c) => {
    const u = await requireStaff(c, "content");
    const v = await one(c.env, "SELECT * FROM versions WHERE id = ?", c.params.vid);
    if (!v) throw notFound();
    const it = await one(c.env, "SELECT * FROM items WHERE id = ?", v.item_id);
    const p = await one(c.env, "SELECT p.*, u.email, u.name AS user_name, u.created_at AS user_created FROM publishers p JOIN users u ON u.id = p.user_id WHERE p.user_id = ?", it.publisher_id);
    const prev = await one(c.env, "SELECT * FROM versions WHERE item_id = ? AND stage IN ('approved','superseded') AND id != ? ORDER BY seq DESC LIMIT 1", it.id, v.id);
    const history = await all(c.env, "SELECT id, seq, stage, risk, version_name, version_code, cert_sha256, submitted_at, decided_at, decision_reason FROM versions WHERE item_id = ? ORDER BY seq DESC", it.id);
    const stats = await one(c.env, `SELECT COUNT(*) AS total, SUM(CASE WHEN v.stage IN ('approved','superseded') THEN 1 ELSE 0 END) AS approved,
        SUM(CASE WHEN v.stage IN ('rejected','auto_rejected') THEN 1 ELSE 0 END) AS rejected FROM versions v JOIN items i ON i.id = v.item_id WHERE i.publisher_id = ?`, it.publisher_id);
    const reports = await one(c.env, "SELECT COUNT(*) AS n FROM reports WHERE (target_type = 'store' AND target_id = ?) OR (target_type IN ('item','copyright','security') AND target_id IN (SELECT id FROM items WHERE publisher_id = ?))", it.publisher_id, it.publisher_id);
    const perms = parse(v.permissions_json, []);
    const prevPerms = prev ? parse(prev.permissions_json, []).map((x) => x.name) : null;
    const meta = parse(v.meta_json);
    await auditNow(c.env, u.id, "review.opened", `version:${v.id}`, {}, c.ip);
    return json({
      ok: true,
      version: {
        id: v.id, seq: v.seq, stage: v.stage, risk: v.risk, versionName: v.version_name, versionCode: v.version_code, size: v.size, sha256: v.sha256, file: v.file_name,
        package: v.package_name, cert: v.cert_sha256, minSdk: v.min_sdk, targetSdk: v.target_sdk, submittedAt: v.submitted_at, scannedAt: v.scanned_at, decidedAt: v.decided_at,
        claimedBy: v.claimed_by, reason: v.decision_reason, releaseNotes: v.release_notes, checklist: parse(v.checklist_json), declaration: parse(v.declaration_json, null),
        ownership: { ...parse(v.ownership_json), proofUrls: (parse(v.ownership_json).proofKeys || []).map((k, n) => `/api/admin/reviews/${v.id}/proof/${n}`) },
        scan: parse(v.scan_json), permissions: perms.map((x) => ({ ...x, added: prevPerms ? !prevPerms.includes(x.name) : false })),
        removedPerms: prevPerms ? prevPerms.filter((n) => !perms.some((x) => x.name === n)) : [],
        meta: { ...meta, iconUrl: mediaUrl(meta.icon), shotUrls: (meta.shots || []).map(mediaUrl) },
        changes: prev ? diffMeta(it, meta) : null,
      },
      item: { id: it.id, slug: it.slug, type: it.type, status: it.status, title: it.title, lockedPackage: it.package_name, lockedCert: it.cert_sha256, downloads: it.downloads, publishedAt: it.published_at },
      publisher: { id: p.user_id, store: p.store_name, slug: p.slug, legalName: p.legal_name, email: p.email, level: p.level, status: p.status, verifiedAt: p.verified_at, country: p.country, since: p.user_created, stats, reports: reports.n, isMe: p.user_id === u.id },
      previous: prev && { id: prev.id, versionName: prev.version_name, versionCode: prev.version_code, cert: prev.cert_sha256, package: prev.package_name },
      history, checklist: CHECKLIST[it.type],
      timeline: await all(c.env, "SELECT a.action, a.created_at, a.details, u.name AS actor FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id WHERE a.target = ? ORDER BY a.id", `version:${v.id}`),
    });
  });

  r.on("POST", "/api/admin/reviews/:vid/claim", async (c) => {
    const u = await requireStaff(c, "content");
    const v = await one(c.env, "SELECT v.*, i.publisher_id FROM versions v JOIN items i ON i.id = v.item_id WHERE v.id = ?", c.params.vid);
    if (!v || v.stage !== "human_review") throw bad("ليس في طابور المراجعة");
    if (v.publisher_id === u.id) throw forbidden("لا تراجع عملك بنفسك");
    if (v.claimed_by && v.claimed_by !== u.id && now() - v.claimed_at < 4 * H) throw bad("مراجع آخر يعمل على هذا العمل الآن");
    const release = (await body(c.request).catch(() => ({}))).release;
    await batch(c.env, [
      stmt(c.env, "UPDATE versions SET claimed_by = ?, claimed_at = ? WHERE id = ?", release ? null : u.id, release ? null : now(), v.id),
      audit(c.env, u.id, release ? "review.released" : "review.claimed", `version:${v.id}`, {}, c.ip),
    ]);
    return json({ ok: true });
  });

  r.on("POST", "/api/admin/reviews/:vid/checklist", async (c) => {
    const u = await requireStaff(c, "content");
    const b = await body(c.request);
    const v = await one(c.env, "SELECT v.checklist_json, v.stage, i.type FROM versions v JOIN items i ON i.id = v.item_id WHERE v.id = ?", c.params.vid);
    if (!v || v.stage !== "human_review") throw bad("ليس في طابور المراجعة");
    const keys = CHECKLIST[v.type].map(([k]) => k);
    if (!keys.includes(b.key)) throw bad("بند غير معروف");
    const cl = parse(v.checklist_json);
    cl[b.key] = b.value ? { by: u.id, at: now() } : undefined;
    await run(c.env, "UPDATE versions SET checklist_json = ? WHERE id = ?", JSON.stringify(cl), c.params.vid);
    return json({ ok: true, checklist: cl });
  });

  r.on("POST", "/api/admin/reviews/:vid/rescan", async (c) => {
    const u = await requireStaff(c, "content");
    const v = await one(c.env, "SELECT stage FROM versions WHERE id = ?", c.params.vid);
    if (!v) throw notFound();
    await auditNow(c.env, u.id, "review.rescan", `version:${c.params.vid}`, {}, c.ip);
    const res = await scanVersion(c.env, c, c.params.vid, { rescan: v.stage !== "human_review" && v.stage !== "scanning" });
    return json({ ok: true, risk: res?.risk });
  });

  // The reviewer downloads the quarantined file to test it on an isolated phone.
  r.on("GET", "/api/admin/reviews/:vid/file", async (c) => {
    const u = await requireStaff(c, "content");
    const v = await one(c.env, "SELECT v.*, i.slug, i.type FROM versions v JOIN items i ON i.id = v.item_id WHERE v.id = ?", c.params.vid);
    if (!v || !v.file_key) throw notFound();
    const obj = await c.env.FILES.get(v.file_key);
    if (!obj) throw notFound();
    await auditNow(c.env, u.id, "review.file_downloaded", `version:${v.id}`, {}, c.ip);
    const ext = v.type === "book" ? "pdf" : "apk";
    return new Response(obj.body, { headers: { "content-type": ext === "pdf" ? "application/pdf" : "application/vnd.android.package-archive", "content-disposition": `attachment; filename="REVIEW-${v.slug}-${v.seq}.${ext}"`, "cache-control": "no-store", "content-length": String(obj.size), "x-content-type-options": "nosniff" } });
  });
  r.on("GET", "/api/admin/reviews/:vid/proof/:n", async (c) => {
    const u = await requireStaff(c, "content");
    const v = await one(c.env, "SELECT ownership_json FROM versions WHERE id = ?", c.params.vid);
    const key = v && (parse(v.ownership_json).proofKeys || [])[Number(c.params.n)];
    if (!key) throw notFound();
    await auditNow(c.env, u.id, "review.proof_opened", `version:${c.params.vid}`, { n: c.params.n }, c.ip);
    return privateImage(c, key);
  });

  r.on("POST", "/api/admin/reviews/:vid/decide", async (c) => {
    const u = await requireStaff(c, "content");
    const b = await body(c.request);
    const v = await one(c.env, "SELECT * FROM versions WHERE id = ?", c.params.vid);
    if (!v || v.stage !== "human_review") throw bad("هذا الإصدار ليس في طابور المراجعة");
    const it = await one(c.env, "SELECT * FROM items WHERE id = ?", v.item_id);
    if (it.publisher_id === u.id) throw forbidden("لا تقرر في عملك بنفسك (فصل المهام)");
    const decision = b.decision;
    if (!["approve", "changes", "reject"].includes(decision)) throw bad("قرار غير معروف");
    const reason = reasonOf(b, decision === "approve" ? 0 : 10);
    if (decision === "approve") {
      const cl = parse(v.checklist_json);
      const missing = CHECKLIST[it.type].filter(([k]) => !cl[k]).map(([, t]) => t);
      if (missing.length) throw bad("أكمل قائمة المراجعة قبل القبول: " + missing.join("، "));
      if (v.risk === "red") {
        if (u.role !== "sysadmin") throw forbidden("العمل المصنّف أحمر لا يقبله إلا مدير النظام بتبرير موثّق");
        if (reason.length < 30) throw bad("قبول عمل أحمر يحتاج تبريراً مكتوباً (30 حرفاً على الأقل)");
      }
      await approve(c, u, v, it, reason, !!b.featured);
    } else {
      const stage = decision === "changes" ? "changes_requested" : "rejected";
      await batch(c.env, [
        stmt(c.env, "UPDATE versions SET stage = ?, reviewer_id = ?, decision_reason = ?, decided_at = ?, claimed_by = NULL WHERE id = ?", stage, u.id, reason, now(), v.id),
        stmt(c.env, "UPDATE items SET status = CASE WHEN published_at IS NULL THEN (CASE WHEN prereg_status = 'approved' THEN 'coming_soon' ELSE 'draft' END) ELSE status END, updated_at = ? WHERE id = ?", now(), it.id),
        audit(c.env, u.id, decision === "changes" ? "review.changes_requested" : "review.rejected", `version:${v.id}`, { reason }, c.ip),
      ]);
      const meta = parse(v.meta_json);
      await notifyUser(c.env, c, it.publisher_id, `review.${decision}`, decision === "changes" ? `«${meta.title || it.title}» يحتاج تعديلات` : `رُفض «${meta.title || it.title}»`, reason, `/publisher#/releases/${v.id}`, { email: (await one(c.env, "SELECT email FROM users WHERE id = ?", it.publisher_id)).email });
    }
    return json({ ok: true });
  });

  // ------------------------------------------------------------ KYC
  r.on("GET", "/api/admin/kyc", async (c) => {
    await requireStaff(c, "kyc");
    const status = c.url.searchParams.get("status") || "pending";
    const s = await settings(c.env);
    const rows = await all(c.env, `SELECT k.id, k.kind, k.status, k.doc_type, k.data_json, k.created_at, k.decided_at, k.reason, p.store_name, p.slug, u.email, u.name
      FROM kyc_cases k JOIN users u ON u.id = k.user_id LEFT JOIN publishers p ON p.user_id = k.user_id WHERE k.status = ? ORDER BY k.created_at ASC LIMIT 200`, status);
    return json({ ok: true, sla_hours: Number(s.kyc_sla_hours), items: rows.map((k) => { const d = parse(k.data_json); return { id: k.id, kind: k.kind, status: k.status, docType: k.doc_type, created_at: k.created_at, due_at: k.created_at + Number(s.kyc_sla_hours) * H, decided_at: k.decided_at, reason: k.reason, store: k.store_name, email: k.email, name: d.legalName || d.holder || k.name, country: d.country, flags: [d.duplicateOf ? "وثيقة مستخدمة في حساب آخر" : null, k.kind === "payout" && !d.nameMatch ? "الاسم لا يطابق الهوية" : null, d.payout && !d.payout.nameMatch ? "اسم حساب الاستلام لا يطابق الهوية" : null].filter(Boolean), withPayout: !!d.payout }; }) });
  });

  r.on("GET", "/api/admin/kyc/:id", async (c) => {
    const u = await requireStaff(c, "kyc");
    const k = await one(c.env, "SELECT * FROM kyc_cases WHERE id = ?", c.params.id);
    if (!k) throw notFound();
    const p = await one(c.env, "SELECT p.*, u.email, u.phone, u.created_at AS user_created, u.email_verified, u.totp_enabled FROM publishers p JOIN users u ON u.id = p.user_id WHERE p.user_id = ?", k.user_id);
    const prior = await all(c.env, "SELECT id, kind, status, reason, created_at, decided_at FROM kyc_cases WHERE user_id = ? AND id != ? ORDER BY created_at DESC", k.user_id, k.id);
    const files = parse(k.files_json, []);
    const labels = parse(k.data_json).fileLabels || (k.kind === "payout" ? ["إثبات ملكية الحساب"] : k.doc_type === "passport" ? ["صفحة الجواز", "السيلفي الحي"] : ["وجه الوثيقة", "ظهر الوثيقة", "السيلفي الحي"]);
    return json({
      ok: true,
      case: { id: k.id, kind: k.kind, status: k.status, docType: k.doc_type, last4: k.doc_last4, challenge: k.challenge, data: parse(k.data_json), created_at: k.created_at, decided_at: k.decided_at, reason: k.reason, filesDeleted: !!k.files_deleted_at, isMe: k.user_id === u.id,
        files: k.files_deleted_at ? [] : files.map((_, n) => ({ label: labels[n] || `ملف ${n + 1}`, url: `/api/admin/kyc/${k.id}/file/${n}` })) },
      publisher: p && { store: p.store_name, slug: p.slug, bio: p.bio, website: p.website, whatsapp: p.whatsapp, telegram: p.telegram, level: p.level, status: p.status, email: p.email, phone: p.phone, since: p.user_created, emailVerified: !!p.email_verified, totp: !!p.totp_enabled, logo: mediaUrl(p.logo_key) },
      prior,
    });
  });

  // Opening an identity file is logged AND the publisher is told (transparency).
  r.on("GET", "/api/admin/kyc/:id/file/:n", async (c) => {
    const u = await requireStaff(c, "kyc");
    const k = await one(c.env, "SELECT * FROM kyc_cases WHERE id = ?", c.params.id);
    const key = k && !k.files_deleted_at && parse(k.files_json, [])[Number(c.params.n)];
    if (!key) throw notFound("الملف حُذف وفق سياسة الاحتفاظ");
    if (k.user_id === u.id) throw forbidden("لا تفتح ملف توثيقك");
    await auditNow(c.env, u.id, "kyc.file_opened", `kyc:${k.id}`, { n: c.params.n }, c.ip);
    if (await limit(c.env, `kycnotify:${k.id}:${u.id}`, 1, 6 * H)) {
      await notifyUser(c.env, c, k.user_id, "kyc.file_opened", "فُتح ملف توثيقك", `فتحه ${ROLE_AR[u.role]} من فريق سوق بشرى للمراجعة. نحذف الصور بعد القرار وفق سياسة الخصوصية`, "/publisher#/verify");
    }
    return privateImage(c, key);
  });

  r.on("POST", "/api/admin/kyc/:id/decide", async (c) => {
    const u = await requireStaff(c, "kyc");
    const b = await body(c.request);
    const k = await one(c.env, "SELECT * FROM kyc_cases WHERE id = ? AND status = 'pending'", c.params.id);
    if (!k) throw bad("الطلب ليس قيد المراجعة");
    if (k.user_id === u.id) throw forbidden("لا تقرر في توثيقك بنفسك");
    const approveIt = b.decision === "approve";
    if (!approveIt && b.decision !== "reject") throw bad("قرار غير معروف");
    const reason = reasonOf(b, approveIt ? 0 : 10);
    const d = parse(k.data_json);
    if (approveIt && k.kind === "payout" && !d.nameMatch && reason.length < 20) throw bad("الاسم لا يطابق الهوية: اكتب سبب القبول (شركة/تفويض موثّق)");
    // The identity request may carry the payout method: approve both, or the identity only.
    const payoutOk = approveIt && k.kind === "identity" && d.payout && b.payout !== "reject";
    if (payoutOk && !d.payout.nameMatch && reason.length < 20) throw bad("اسم حساب الاستلام لا يطابق الهوية: اكتب سبب قبوله، أو اعتمد الهوية فقط");
    const payoutReason = approveIt && d.payout && b.payout === "reject" ? str(b.payoutReason, { min: 10, max: 500, name: "سبب رفض وسيلة الاستلام" }) : null;
    const p = await one(c.env, "SELECT * FROM publishers WHERE user_id = ?", k.user_id);
    const s = await settings(c.env);
    const ops = [stmt(c.env, "UPDATE kyc_cases SET status = ?, reviewer_id = ?, reason = ?, decided_at = ? WHERE id = ?", approveIt ? "approved" : "rejected", u.id, reason || null, now(), k.id),
      audit(c.env, u.id, approveIt ? "kyc.approved" : "kyc.rejected", `kyc:${k.id}`, { kind: k.kind, reason }, c.ip)];
    if (k.kind === "identity") {
      ops.push(approveIt
        ? stmt(c.env, "UPDATE publishers SET level = MAX(level, 2), status = 'verified', verified_at = ?, reject_reason = NULL WHERE user_id = ?", now(), k.user_id)
        : stmt(c.env, "UPDATE publishers SET status = 'rejected', reject_reason = ? WHERE user_id = ?", reason, k.user_id));
      if (payoutOk) ops.push(stmt(c.env, "UPDATE publishers SET level = 3, seller_at = COALESCE(seller_at, ?), payout_json = ? WHERE user_id = ?",
        now(), JSON.stringify({ method: d.payout.method, holder: d.payout.holder, account: d.payout.account, bankName: d.payout.bankName }), k.user_id));
      if (approveIt) ops.push(stmt(c.env, "UPDATE kyc_cases SET data_json = ? WHERE id = ?", JSON.stringify({ ...d, payoutDecision: d.payout ? (payoutOk ? "approved" : "rejected") : null, payoutReason }), k.id));
    } else if (approveIt) {
      ops.push(stmt(c.env, "UPDATE publishers SET level = 3, seller_at = COALESCE(seller_at, ?), payout_json = ?, payout_changed_at = ? WHERE user_id = ?",
        now(), JSON.stringify({ method: d.method, holder: d.holder, account: d.account, bankName: d.bankName }), p.payout_json ? now() : null, k.user_id));
    }
    await batch(c.env, ops);
    if (Number(s.kyc_retention_days) === 0) await deleteKycFiles(c.env, k);
    const email = (await one(c.env, "SELECT email FROM users WHERE id = ?", k.user_id)).email;
    const what = k.kind === "identity" ? (d.payout ? "توثيق الهوية ووسيلة الاستلام" : "توثيق الهوية") : "وسيلة استلام الأموال";
    const okBody = k.kind !== "identity" ? "يمكنك الآن البيع والسحب"
      : payoutOk ? "يمكنك الآن إرسال أعمالك للمراجعة والبيع والسحب. ظهرت شارة «ناشر موثّق» في متجرك"
      : payoutReason ? `اعتُمدت هويتك ويمكنك نشر الأعمال المجانية. لم تُعتمد وسيلة الاستلام: ${payoutReason}`
      : "يمكنك الآن إرسال أعمالك للمراجعة. ظهرت شارة «ناشر موثّق» في متجرك";
    await notifyUser(c.env, c, k.user_id, `kyc.${approveIt ? "approved" : "rejected"}`, approveIt ? `✅ اعتُمد ${what}` : `لم يُعتمد ${what}`,
      approveIt ? okBody : `السبب: ${reason}. صحّح وأعد التقديم`, "/publisher#/verify", { email });
    return json({ ok: true });
  });

  // ------------------------------------------------------------ money
  r.on("GET", "/api/admin/payments", async (c) => {
    await requireStaff(c, "finance");
    const status = c.url.searchParams.get("status") || "awaiting_verification";
    const rows = await all(c.env, `SELECT o.*, i.title, i.type, u.name AS buyer, u.email AS buyer_email, p.store_name,
        (SELECT COUNT(*) FROM orders x WHERE x.user_id = o.user_id AND x.status = 'refunded') AS buyer_refunds,
        (SELECT COUNT(*) FROM orders x WHERE x.user_id = o.user_id AND x.status = 'paid') AS buyer_paid
      FROM orders o JOIN items i ON i.id = o.item_id JOIN users u ON u.id = o.user_id JOIN publishers p ON p.user_id = o.publisher_id
      WHERE o.status = ? ORDER BY o.created_at ASC LIMIT 200`, status);
    const bank = parse((await settings(c.env)).bank_json);
    return json({ ok: true, bank, items: rows.map((o) => ({ id: o.id, number: o.number, amount: o.amount, commission: o.commission, status: o.status, ref: o.payment_ref, payer: o.payer_name, buyer: o.buyer, buyerEmail: o.buyer_email, buyerPaid: o.buyer_paid, buyerRefunds: o.buyer_refunds, title: o.title, type: o.type, store: o.store_name, created_at: o.created_at, receipt: o.receipt_key ? `/api/admin/payments/${o.id}/receipt` : null, note: o.note, nameMatch: normalizeAr(o.payer_name || "") === normalizeAr(o.buyer || ""), ocr: parse(o.ocr_json, null) })) });
  });
  r.on("GET", "/api/admin/payments/:id/receipt", async (c) => {
    const u = await requireStaff(c, "finance");
    const o = await one(c.env, "SELECT receipt_key FROM orders WHERE id = ?", c.params.id);
    if (!o || !o.receipt_key) throw notFound();
    await auditNow(c.env, u.id, "payment.receipt_opened", `order:${c.params.id}`, {}, c.ip);
    return privateImage(c, o.receipt_key);
  });
  // Result of reading the receipt in the admin's browser (Tesseract). The server does the
  // comparison and checks the reference against every other order; a human still decides.
  r.on("POST", "/api/admin/payments/:id/ocr", async (c) => {
    const u = await requireStaff(c, "finance");
    const b = await body(c.request, 50_000);
    const o = await one(c.env, "SELECT id, amount, payment_ref, payer_name FROM orders WHERE id = ?", c.params.id);
    if (!o) throw notFound();
    const digitsOf = (s) => String(s || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/\D/g, "");
    const refs = [...new Set((Array.isArray(b.refs) ? b.refs : []).map(digitsOf).filter((x) => x.length >= 6 && x.length <= 24))].slice(0, 8);
    const amounts = [...new Set((Array.isArray(b.amounts) ? b.amounts : []).map(Number).filter((x) => Number.isFinite(x) && x > 0 && x < 1e9))].slice(0, 8);
    const want = digitsOf(o.payment_ref);
    const refMatch = !!want && refs.some((r) => r === want || (r.length >= 8 && (r.includes(want) || want.includes(r))));
    const amountMatch = amounts.includes(o.amount);
    let dup = null;
    for (const r of refs) {
      const other = await one(c.env, "SELECT number FROM orders WHERE id != ? AND payment_ref IS NOT NULL AND REPLACE(REPLACE(payment_ref, ' ', ''), '-', '') LIKE ?", o.id, `%${r}%`);
      if (other) { dup = other.number; break; }
    }
    const res = { refs, amounts, refMatch, amountMatch, dup, confidence: Math.round(Number(b.confidence) || 0), at: now(), by: u.id };
    await batch(c.env, [
      stmt(c.env, "UPDATE orders SET ocr_json = ? WHERE id = ?", JSON.stringify(res), o.id),
      audit(c.env, u.id, "payment.ocr", `order:${o.id}`, { refMatch, amountMatch, dup }, c.ip),
    ]);
    if (dup) await notifyStaff(c.env, c, "payment.mismatch", "إيصال مستخدم في طلب آخر؟", `رقم العملية في الإيصال يظهر أيضاً في ${dup}`, "/payments?status=needs_review");
    return json({ ok: true, ocr: res });
  });

  r.on("POST", "/api/admin/payments/:id/decide", async (c) => {
    const u = await requireStaff(c, "finance");
    const b = await body(c.request);
    const o = await one(c.env, "SELECT o.*, COALESCE((SELECT title FROM bundles WHERE id = o.bundle_id), i.title) AS title FROM orders o JOIN items i ON i.id = o.item_id WHERE o.id = ?", c.params.id);
    if (!o || !["awaiting_verification", "needs_review"].includes(o.status)) throw bad("الطلب ليس بانتظار المطابقة");
    if (o.publisher_id === u.id || o.user_id === u.id) throw forbidden("لا تعتمد طلباً أنت طرف فيه");
    const s = await settings(c.env);
    if (b.decision === "confirm") {
      const received = b.received === undefined ? o.amount : int(b.received, { min: 0, name: "المبلغ المستلم" });
      if (received !== o.amount) {
        await batch(c.env, [stmt(c.env, "UPDATE orders SET status = 'needs_review', note = ? WHERE id = ?", `المبلغ المستلم ${received} بدل ${o.amount}`, o.id), audit(c.env, u.id, "payment.mismatch", `order:${o.id}`, { received }, c.ip)]);
        await notifyUser(c.env, c, o.user_id, "payment.mismatch", "المبلغ المحوّل لا يطابق السعر", `استلمنا ${received.toLocaleString("ar")} ج.س بدل ${o.amount.toLocaleString("ar")}. سيتواصل معك الدعم`, `/account/orders/${o.number}`);
        return json({ ok: true, mismatch: true });
      }
      const avail = now() + Number(s.hold_days) * DAY;
      await batch(c.env, [
        stmt(c.env, "UPDATE orders SET status = 'paid', paid_at = ?, verified_by = ?, note = ? WHERE id = ?", now(), u.id, str(b.note, { max: 300 }) || null, o.id),
        ...grantStmts(c.env, o, o.bundle_id ? (await all(c.env, "SELECT item_id FROM bundle_items WHERE bundle_id = ?", o.bundle_id)).map((x) => x.item_id) : [o.item_id]),
        stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'sale', ?, ?, ?, ?, ?)", id("l"), o.publisher_id, o.amount, o.id, avail, o.number, now()),
        stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'commission', ?, ?, ?, ?, ?)", id("l"), o.publisher_id, -o.commission, o.id, avail, `عمولة ${s.commission_pct}%`, now()),
        audit(c.env, u.id, "payment.confirmed", `order:${o.id}`, { amount: o.amount, ref: o.payment_ref }, c.ip),
      ]);
      await notifyUser(c.env, c, o.user_id, "order.paid", `✅ تم تأكيد الدفع: «${o.title}»`, "العمل الآن في مكتبتك ويمكنك تنزيله", "/account/library", { email: (await one(c.env, "SELECT email FROM users WHERE id = ?", o.user_id)).email });
      await notifyUser(c.env, c, o.publisher_id, "sale", `💰 عملية بيع: «${o.title}»`, `${(o.amount - o.commission).toLocaleString("ar")} ج.س صافي — تصبح قابلة للسحب بعد ${s.hold_days} يوماً`, "/publisher#/earnings");
    } else if (b.decision === "reject") {
      const reason = reasonOf(b, 10);
      await batch(c.env, [stmt(c.env, "UPDATE orders SET status = 'awaiting_payment', payment_ref = NULL, note = ?, expires_at = ? WHERE id = ?", reason, now() + Number(s.order_ttl_hours) * H, o.id), audit(c.env, u.id, "payment.rejected", `order:${o.id}`, { reason, ref: o.payment_ref }, c.ip)]);
      await notifyUser(c.env, c, o.user_id, "payment.rejected", "لم نتمكن من تأكيد تحويلك", reason, `/account/orders/${o.number}`);
    } else if (b.decision === "cancel") {
      const reason = reasonOf(b, 10);
      await batch(c.env, [stmt(c.env, "UPDATE orders SET status = 'cancelled', note = ? WHERE id = ?", reason, o.id), audit(c.env, u.id, "payment.cancelled", `order:${o.id}`, { reason }, c.ip)]);
      await notifyUser(c.env, c, o.user_id, "payment.cancelled", "أُلغي طلبك", reason, `/account/orders/${o.number}`);
    } else throw bad("قرار غير معروف");
    return json({ ok: true });
  });

  r.on("GET", "/api/admin/refunds", async (c) => {
    await requireStaff(c, "finance");
    const status = c.url.searchParams.get("status") || "open";
    const rows = await all(c.env, `SELECT r.*, o.number, o.amount, o.commission, o.paid_at, i.title, u.name AS buyer, p.store_name,
        (SELECT COUNT(*) FROM refunds x WHERE x.user_id = r.user_id) AS buyer_refunds
      FROM refunds r JOIN orders o ON o.id = r.order_id JOIN items i ON i.id = o.item_id JOIN users u ON u.id = r.user_id JOIN publishers p ON p.user_id = o.publisher_id
      WHERE r.status = ? ORDER BY r.created_at ASC LIMIT 200`, status);
    return json({ ok: true, items: rows });
  });
  r.on("POST", "/api/admin/refunds/:id/decide", async (c) => {
    const u = await requireStaff(c, "finance");
    const b = await body(c.request);
    const rf = await one(c.env, "SELECT r.*, o.amount, o.commission, o.publisher_id, o.item_id, o.number, o.user_id AS buyer_id FROM refunds r JOIN orders o ON o.id = r.order_id WHERE r.id = ? AND r.status = 'open'", c.params.id);
    if (!rf) throw bad("الطلب ليس مفتوحاً");
    const reason = reasonOf(b, 5);
    if (b.decision === "approve") {
      await batch(c.env, [
        stmt(c.env, "UPDATE refunds SET status = 'approved', decided_by = ?, decision = ?, decided_at = ? WHERE id = ?", u.id, reason, now(), rf.id),
        stmt(c.env, "UPDATE orders SET status = 'refunded' WHERE id = ?", rf.order_id),
        stmt(c.env, "UPDATE entitlements SET revoked_at = ? WHERE user_id = ? AND (order_id = ? OR item_id = ?)", now(), rf.buyer_id, rf.order_id, rf.item_id),
        stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'refund', ?, ?, ?, ?, ?)", id("l"), rf.publisher_id, -rf.amount, rf.order_id, now(), `استرداد ${rf.number}`, now()),
        stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'refund_commission', ?, ?, ?, ?, ?)", id("l"), rf.publisher_id, rf.commission, rf.order_id, now(), "إرجاع العمولة", now()),
        audit(c.env, u.id, "refund.approved", `order:${rf.order_id}`, { reason, amount: rf.amount }, c.ip),
      ]);
      await notifyUser(c.env, c, rf.buyer_id, "refund.approved", "✅ قُبل طلب الاسترداد", `سيُعاد ${rf.amount.toLocaleString("ar")} ج.س لحسابك. ${reason}`, `/account/orders/${rf.number}`);
      await notifyUser(c.env, c, rf.publisher_id, "refund.approved", "استرداد على أحد أعمالك", `${rf.number} — ${reason}. لك حق الاعتراض عبر الدعم`, "/publisher#/earnings");
    } else if (b.decision === "reject") {
      await batch(c.env, [stmt(c.env, "UPDATE refunds SET status = 'rejected', decided_by = ?, decision = ?, decided_at = ? WHERE id = ?", u.id, reason, now(), rf.id), audit(c.env, u.id, "refund.rejected", `order:${rf.order_id}`, { reason }, c.ip)]);
      await notifyUser(c.env, c, rf.buyer_id, "refund.rejected", "لم يُقبل طلب الاسترداد", reason, `/account/orders/${rf.number}`);
    } else throw bad("قرار غير معروف");
    return json({ ok: true });
  });

  r.on("GET", "/api/admin/payouts", async (c) => {
    await requireStaff(c, "finance");
    const status = c.url.searchParams.get("status") || "open";
    const where = status === "open" ? "po.status IN ('requested','approved_once','approved')" : "po.status = ?";
    const rows = await all(c.env, `SELECT po.*, p.store_name, p.legal_name, a1.name AS a1, a2.name AS a2,
        (SELECT COALESCE(SUM(amount),0) FROM ledger l WHERE l.publisher_id = po.publisher_id) AS balance,
        (SELECT COUNT(*) FROM refunds r JOIN orders o ON o.id = r.order_id WHERE o.publisher_id = po.publisher_id AND r.created_at > ?) AS recent_refunds
      FROM payouts po JOIN publishers p ON p.user_id = po.publisher_id LEFT JOIN users a1 ON a1.id = po.approved_by LEFT JOIN users a2 ON a2.id = po.approved_by2
      WHERE ${where} ORDER BY po.created_at ASC LIMIT 200`, now() - 30 * DAY, ...(status === "open" ? [] : [status]));
    const s = await settings(c.env);
    return json({ ok: true, fourEyesAbove: Number(s.four_eyes_above), items: rows.map((x) => ({ ...x, method: parse(x.method_json), method_json: undefined, needsTwo: x.amount > Number(s.four_eyes_above) })) });
  });
  r.on("POST", "/api/admin/payouts/:id/decide", async (c) => {
    const u = await requireStaff(c, "finance");
    const b = await body(c.request);
    const po = await one(c.env, "SELECT * FROM payouts WHERE id = ?", c.params.id);
    if (!po) throw notFound();
    if (po.publisher_id === u.id) throw forbidden("لا تعتمد سحبك بنفسك");
    const s = await settings(c.env);
    const needsTwo = po.amount > Number(s.four_eyes_above);
    const p = await one(c.env, "SELECT store_name FROM publishers WHERE user_id = ?", po.publisher_id);
    if (b.decision === "approve") {
      if (po.status === "requested") {
        const next = needsTwo ? "approved_once" : "approved";
        await batch(c.env, [stmt(c.env, "UPDATE payouts SET status = ?, approved_by = ? WHERE id = ?", next, u.id, po.id), audit(c.env, u.id, "payout.approved1", `payout:${po.id}`, { amount: po.amount }, c.ip)]);
        if (needsTwo) await notifyStaff(c.env, c, "payout.second", `سحب ${po.amount.toLocaleString("ar")} ج.س بانتظار الموافقة الثانية`, `${p.store_name} — وافق ${u.name}`, "/payouts");
      } else if (po.status === "approved_once") {
        if (po.approved_by === u.id) throw forbidden("الموافقة الثانية يجب أن تكون من شخص آخر (Four-eyes)");
        await batch(c.env, [stmt(c.env, "UPDATE payouts SET status = 'approved', approved_by2 = ? WHERE id = ?", u.id, po.id), audit(c.env, u.id, "payout.approved2", `payout:${po.id}`, { amount: po.amount }, c.ip)]);
      } else throw bad("لا يمكن اعتماد هذا الطلب");
    } else if (b.decision === "paid") {
      if (po.status !== "approved") throw bad("اعتمد الطلب أولاً");
      const ref = str(b.ref, { min: 3, max: 60, name: "رقم التحويل" });
      await batch(c.env, [stmt(c.env, "UPDATE payouts SET status = 'paid', paid_ref = ?, decided_at = ? WHERE id = ?", ref, now(), po.id), audit(c.env, u.id, "payout.paid", `payout:${po.id}`, { ref, amount: po.amount }, c.ip)]);
      await notifyUser(c.env, c, po.publisher_id, "payout.paid", `🏦 حُوّل ${po.amount.toLocaleString("ar")} ج.س إلى حسابك`, `رقم التحويل: ${ref}`, "/publisher#/earnings", { email: (await one(c.env, "SELECT email FROM users WHERE id = ?", po.publisher_id)).email });
    } else if (b.decision === "reject") {
      if (!["requested", "approved_once", "approved"].includes(po.status)) throw bad("لا يمكن رفض هذا الطلب");
      const reason = reasonOf(b, 10);
      await batch(c.env, [
        stmt(c.env, "UPDATE payouts SET status = 'rejected', reason = ?, decided_at = ? WHERE id = ?", reason, now(), po.id),
        stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, payout_id, available_at, note, created_at) VALUES (?, ?, 'payout_reversal', ?, ?, ?, ?, ?)", id("l"), po.publisher_id, po.amount, po.id, now(), "إلغاء طلب سحب", now()),
        audit(c.env, u.id, "payout.rejected", `payout:${po.id}`, { reason }, c.ip),
      ]);
      await notifyUser(c.env, c, po.publisher_id, "payout.rejected", "لم يُعتمد طلب السحب", reason, "/publisher#/earnings");
    } else throw bad("قرار غير معروف");
    return json({ ok: true });
  });

  // ------------------------------------------------------------ reports & moderation
  r.on("GET", "/api/admin/reports", async (c) => {
    await requireStaff(c, "reports");
    const status = c.url.searchParams.get("status") || "open";
    const rows = await all(c.env, `SELECT r.*, u.name AS reporter, CASE WHEN r.target_type IN ('item','copyright','security') THEN (SELECT title FROM items WHERE id = r.target_id)
        WHEN r.target_type = 'store' THEN (SELECT store_name FROM publishers WHERE user_id = r.target_id OR slug = r.target_id) WHEN r.target_type = 'review' THEN (SELECT body FROM reviews WHERE id = r.target_id) END AS target_name
      FROM reports r LEFT JOIN users u ON u.id = r.reporter_id WHERE r.status = ? ORDER BY CASE r.target_type WHEN 'security' THEN 0 WHEN 'copyright' THEN 1 ELSE 2 END, r.created_at ASC LIMIT 200`, status);
    return json({ ok: true, items: rows });
  });
  r.on("POST", "/api/admin/reports/:id/resolve", async (c) => {
    const u = await requireStaff(c, "reports");
    const b = await body(c.request);
    const rp = await one(c.env, "SELECT * FROM reports WHERE id = ? AND status = 'open'", c.params.id);
    if (!rp) throw bad("البلاغ ليس مفتوحاً");
    const resolution = reasonOf(b, 5);
    const action = b.action || "dismiss";
    if (action === "suspend_item") await setItemStatus(c, u, rp.target_id, "suspended", resolution);
    else if (action === "hide_review") await run(c.env, "UPDATE reviews SET status = 'hidden' WHERE id = ?", rp.target_id);
    else if (action !== "dismiss" && action !== "warn") throw bad("إجراء غير معروف");
    await batch(c.env, [stmt(c.env, "UPDATE reports SET status = ?, handled_by = ?, resolution = ? WHERE id = ?", action === "dismiss" ? "dismissed" : "actioned", u.id, resolution, rp.id), audit(c.env, u.id, `report.${action}`, `report:${rp.id}`, { resolution, target: rp.target_id }, c.ip)]);
    if (rp.reporter_id) await notifyUser(c.env, c, rp.reporter_id, "report.resolved", "شكراً لبلاغك", action === "dismiss" ? `راجعنا البلاغ ولم نجد مخالفة: ${resolution}` : `اتخذنا إجراءً: ${resolution}`, "/");
    return json({ ok: true });
  });

  r.on("GET", "/api/admin/items", async (c) => {
    await requireStaff(c, "content");
    const q = c.url.searchParams.get("q"), status = c.url.searchParams.get("status");
    const where = ["1=1"], args = [];
    if (status) { where.push("i.status = ?"); args.push(status); }
    if (q) { where.push("(i.search_text LIKE ? OR i.title LIKE ? OR i.package_name LIKE ? OR p.store_name LIKE ?)"); args.push(`%${normalizeAr(q)}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
    const rows = await all(c.env, `SELECT i.id, i.slug, i.type, i.title, i.status, i.price, i.downloads, i.rating_sum, i.rating_count, i.featured, i.pinned, i.icon_key, i.package_name, i.published_at, p.store_name, v.risk, v.version_name,
      (SELECT COUNT(*) FROM orders o WHERE o.item_id = i.id AND o.status = 'paid') AS sales FROM items i JOIN publishers p ON p.user_id = i.publisher_id LEFT JOIN versions v ON v.id = i.current_version_id
      WHERE ${where.join(" AND ")} ORDER BY i.updated_at DESC LIMIT 200`, ...args);
    return json({ ok: true, items: rows.map((x) => ({ ...x, icon: mediaUrl(x.icon_key) })) });
  });
  r.on("POST", "/api/admin/items/:id/status", async (c) => {
    const u = await requireStaff(c, "emergency");
    const b = await body(c.request);
    if (!["suspended", "published", "removed"].includes(b.status)) throw bad("حالة غير معروفة");
    await setItemStatus(c, u, c.params.id, b.status, reasonOf(b, 10), { refund: !!b.refund });
    return json({ ok: true });
  });
  r.on("POST", "/api/admin/items/:id/flags", async (c) => {
    const u = await requireStaff(c, "content");
    const b = await body(c.request);
    await batch(c.env, [stmt(c.env, "UPDATE items SET featured = ?, pinned = ? WHERE id = ?", b.featured ? 1 : 0, b.pinned ? 1 : 0, c.params.id), audit(c.env, u.id, "item.flags", `item:${c.params.id}`, { featured: !!b.featured, pinned: !!b.pinned }, c.ip)]);
    return json({ ok: true });
  });

  r.on("GET", "/api/admin/publishers", async (c) => {
    await requireStaff(c, "overview");
    const q = c.url.searchParams.get("q");
    const rows = await all(c.env, `SELECT p.user_id, p.store_name, p.slug, p.level, p.status, p.verified_at, p.country, p.created_at, u.email, u.name, u.status AS user_status,
      (SELECT COUNT(*) FROM items i WHERE i.publisher_id = p.user_id AND i.status = 'published') AS items,
      (SELECT COALESCE(SUM(amount),0) FROM ledger l WHERE l.publisher_id = p.user_id) AS balance,
      (SELECT COALESCE(SUM(amount),0) FROM orders o WHERE o.publisher_id = p.user_id AND o.status = 'paid') AS revenue
      FROM publishers p JOIN users u ON u.id = p.user_id ${q ? "WHERE p.store_name LIKE ? OR u.email LIKE ? OR p.legal_name LIKE ?" : ""} ORDER BY p.created_at DESC LIMIT 200`, ...(q ? [`%${q}%`, `%${q}%`, `%${q}%`] : []));
    return json({ ok: true, items: rows });
  });
  r.on("POST", "/api/admin/publishers/:id/status", async (c) => {
    const u = await requireStaff(c, "emergency");
    const b = await body(c.request);
    const reason = reasonOf(b, 10);
    const p = await one(c.env, "SELECT * FROM publishers WHERE user_id = ?", c.params.id);
    if (!p) throw notFound();
    if (p.user_id === u.id) throw forbidden("لا تغيّر حالة متجرك");
    const ops = [audit(c.env, u.id, `publisher.${b.action}`, `publisher:${p.user_id}`, { reason }, c.ip)];
    if (b.action === "suspend" || b.action === "ban") {
      ops.push(stmt(c.env, "UPDATE publishers SET status = 'suspended' WHERE user_id = ?", p.user_id));
      ops.push(stmt(c.env, "UPDATE items SET status = 'suspended' WHERE publisher_id = ? AND status = 'published'", p.user_id));
      if (b.action === "ban") {
        if (u.role !== "sysadmin") throw forbidden("الحظر النهائي لمدير النظام فقط");
        ops.push(stmt(c.env, "UPDATE users SET status = 'banned' WHERE id = ?", p.user_id));
        ops.push(stmt(c.env, "DELETE FROM sessions WHERE user_id = ?", p.user_id));
        for (const k of await all(c.env, "SELECT kind, doc_hash FROM kyc_cases WHERE user_id = ? AND doc_hash IS NOT NULL", p.user_id))
          ops.push(stmt(c.env, "INSERT OR IGNORE INTO blocklist (kind, value, reason, created_at) VALUES (?, ?, ?, ?)", k.kind === "payout" ? "payout" : "identity", k.doc_hash, reason, now()));
        for (const v of await all(c.env, "SELECT DISTINCT v.cert_sha256 FROM versions v JOIN items i ON i.id = v.item_id WHERE i.publisher_id = ? AND v.cert_sha256 IS NOT NULL", p.user_id))
          if (b.blockCerts) ops.push(stmt(c.env, "INSERT OR IGNORE INTO blocklist (kind, value, reason, created_at) VALUES ('cert', ?, ?, ?)", v.cert_sha256, reason, now()));
      }
    } else if (b.action === "reinstate") {
      ops.push(stmt(c.env, "UPDATE publishers SET status = CASE WHEN level >= 2 THEN 'verified' ELSE 'draft' END WHERE user_id = ?", p.user_id));
      ops.push(stmt(c.env, "UPDATE users SET status = 'active' WHERE id = ? AND status = 'suspended'", p.user_id));
    } else throw bad("إجراء غير معروف");
    await batch(c.env, ops);
    await notifyUser(c.env, c, p.user_id, `publisher.${b.action}`, b.action === "reinstate" ? "أُعيد تفعيل متجرك" : "أُوقف متجرك", reason, "/publisher", { email: (await one(c.env, "SELECT email FROM users WHERE id = ?", p.user_id)).email });
    return json({ ok: true });
  });

  r.on("POST", "/api/admin/blocklist", async (c) => {
    const u = await requireStaff(c, "emergency");
    const b = await body(c.request);
    const kind = ["file", "cert", "package"].includes(b.kind) ? b.kind : null;
    if (!kind) throw bad("نوع غير مدعوم");
    const value = str(b.value, { min: 5, max: 200, name: "القيمة" });
    await batch(c.env, [stmt(c.env, "INSERT OR REPLACE INTO blocklist (kind, value, reason, created_at) VALUES (?, ?, ?, ?)", kind, value, reasonOf(b, 5), now()), audit(c.env, u.id, "blocklist.add", `${kind}:${value}`, {}, c.ip)]);
    return json({ ok: true });
  });

  // Emergency switch: stop all downloads at once.
  r.on("POST", "/api/admin/emergency", async (c) => {
    const u = await requireStaff(c, "emergency");
    const b = await body(c.request);
    const reason = reasonOf(b, 10);
    await setSetting(c.env, "emergency_downloads_off", b.downloadsOff ? "1" : "0");
    await auditNow(c.env, u.id, b.downloadsOff ? "emergency.downloads_off" : "emergency.downloads_on", "system", { reason }, c.ip);
    await notifyStaff(c.env, c, "rescan.alert", b.downloadsOff ? "🛑 أُوقفت كل التنزيلات" : "✅ أُعيد تشغيل التنزيلات", `${u.name}: ${reason}`, "/settings");
    return json({ ok: true });
  });

  // ------------------------------------------------------------ support
  r.on("GET", "/api/admin/tickets", async (c) => {
    await requireStaff(c, "support");
    const status = c.url.searchParams.get("status") || "open";
    const t = await all(c.env, "SELECT t.*, u.name FROM tickets t LEFT JOIN users u ON u.id = t.user_id WHERE t.status = ? ORDER BY t.updated_at ASC LIMIT 100", status);
    const msgs = t.length ? await all(c.env, `SELECT ticket_id, staff, body, created_at FROM ticket_messages WHERE ticket_id IN (${t.map(() => "?").join(",")}) ORDER BY created_at`, ...t.map((x) => x.id)) : [];
    return json({ ok: true, items: t.map((x) => ({ ...x, messages: msgs.filter((m) => m.ticket_id === x.id) })) });
  });
  r.on("POST", "/api/admin/tickets/:id", async (c) => {
    const u = await requireStaff(c, "support");
    const b = await body(c.request);
    const t = await one(c.env, "SELECT * FROM tickets WHERE id = ?", c.params.id);
    if (!t) throw notFound();
    const text = str(b.body, { min: 2, max: 5000, name: "الرد" });
    await batch(c.env, [
      stmt(c.env, "INSERT INTO ticket_messages (id, ticket_id, author_id, staff, body, created_at) VALUES (?, ?, ?, 1, ?, ?)", id("tm"), t.id, u.id, text, now()),
      stmt(c.env, "UPDATE tickets SET status = ?, updated_at = ? WHERE id = ?", b.close ? "closed" : "answered", now(), t.id),
      audit(c.env, u.id, "ticket.reply", `ticket:${t.id}`, {}, c.ip),
    ]);
    if (t.user_id) await notifyUser(c.env, c, t.user_id, "ticket.reply", "رد من فريق الدعم", t.subject, "/account/support", { email: t.email });
    else { const { sendMail } = await import("../lib/mail.js"); await sendMail(c.env, t.email, `رد: ${t.subject}`, text); }
    return json({ ok: true });
  });

  // ------------------------------------------------------------ audit, team, settings
  r.on("GET", "/api/admin/audit", async (c) => {
    await requireStaff(c, "audit");
    const q = c.url.searchParams;
    const where = ["1=1"], args = [];
    if (q.get("target")) { where.push("a.target LIKE ?"); args.push(`%${q.get("target")}%`); }
    if (q.get("action")) { where.push("a.action LIKE ?"); args.push(`${q.get("action")}%`); }
    if (q.get("before")) { where.push("a.id < ?"); args.push(Number(q.get("before"))); }
    const rows = await all(c.env, `SELECT a.*, u.name AS actor, u.role AS actor_role FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id WHERE ${where.join(" AND ")} ORDER BY a.id DESC LIMIT 100`, ...args);
    return json({ ok: true, items: rows });
  });

  r.on("GET", "/api/admin/team", async (c) => {
    await requireStaff(c, "team");
    const rows = await all(c.env, `SELECT u.id, u.name, u.email, u.role, u.status, u.totp_enabled, u.created_at, (SELECT COUNT(*) FROM push_subs p WHERE p.user_id = u.id) AS devices,
      (SELECT MAX(created_at) FROM audit_log a WHERE a.actor_id = u.id) AS last_action FROM users u WHERE u.role IN (${STAFF_ROLES.map(() => "?").join(",")}) ORDER BY u.role`, ...STAFF_ROLES);
    return json({ ok: true, items: rows, roles: STAFF_ROLES.map((r) => ({ id: r, ar: ROLE_AR[r] })) });
  });
  r.on("POST", "/api/admin/team", async (c) => {
    const u = await requireStaff(c, "team");
    const b = await body(c.request);
    const target = await one(c.env, "SELECT * FROM users WHERE email = ?", String(b.email || "").trim().toLowerCase());
    if (!target) throw bad("لا يوجد حساب بهذا البريد. اطلب منه التسجيل في السوق أولاً");
    const role = [...STAFF_ROLES, "user", "publisher"].includes(b.role) ? b.role : null;
    if (!role) throw bad("دور غير معروف");
    if (target.id === u.id) throw forbidden("لا تغيّر دورك بنفسك");
    if (STAFF_ROLES.includes(role) && (await one(c.env, "SELECT 1 FROM publishers WHERE user_id = ?", target.id))) throw forbidden("صاحب متجر ناشر لا يُعطى دور إدارة (تعارض مصالح). استخدم حساباً منفصلاً");
    const back = role === "user" && (await one(c.env, "SELECT 1 FROM publishers WHERE user_id = ?", target.id)) ? "publisher" : role;
    await batch(c.env, [stmt(c.env, "UPDATE users SET role = ? WHERE id = ?", back, target.id), stmt(c.env, "DELETE FROM sessions WHERE user_id = ?", target.id), audit(c.env, u.id, "team.role", `user:${target.id}`, { from: target.role, to: back }, c.ip)]);
    await notifyStaff(c.env, c, "system", "تغيير صلاحيات الفريق", `${target.name}: ${ROLE_AR[target.role]} ← ${ROLE_AR[back]} (بواسطة ${u.name})`, "/team");
    return json({ ok: true });
  });

  r.on("GET", "/api/admin/settings", async (c) => {
    await requireStaff(c, "overview");
    const s = await settings(c.env, true);
    const { vapid_jwk, app_secret, ...pub } = s;
    return json({ ok: true, settings: { ...pub, bank: parse(s.bank_json) }, integrations: { virustotal: !!c.env.VT_API_KEY, email: !!c.env.RESEND_API_KEY, access: !!c.env.ACCESS_AUD } });
  });
  r.on("PUT", "/api/admin/settings", async (c) => {
    const u = await requireStaff(c, "settings");
    const b = await body(c.request);
    const s = await settings(c.env, true);
    const changes = {};
    const nums = { max_open_reviews: [1, 100], hold_days: [7, 60], min_payout: [500, 1e7], four_eyes_above: [0, 1e9], order_ttl_hours: [1, 168], kyc_retention_days: [0, 90], review_sla_hours: [12, 240], kyc_sla_hours: [12, 240], max_apk_mb: [10, 2000], max_book_mb: [5, 500], promo_banner_day: [0, 1e7], promo_search_day: [0, 1e7], promo_max_banner: [0, 5] };
    for (const [k, [mn, mx]] of Object.entries(nums)) if (b[k] !== undefined && String(b[k]) !== s[k]) { changes[k] = int(b[k], { min: mn, max: mx, name: k }); }
    // Commission never changes retroactively or overnight: it is scheduled 30 days ahead.
    if (b.commission_pct !== undefined && String(b.commission_pct) !== s.commission_pct) {
      const pct = int(b.commission_pct, { min: 0, max: 40, name: "العمولة" });
      changes.commission_next = pct;
      changes.commission_next_at = now() + 30 * DAY;
    }
    if (b.bank) changes.bank_json = JSON.stringify({ name: str(b.bank.name, { max: 80 }), holder: str(b.bank.holder, { max: 120 }), account: str(b.bank.account, { max: 40 }), note: str(b.bank.note, { max: 300 }) });
    for (const k of ["support_email", "security_email"]) if (b[k] !== undefined) changes[k] = str(b[k], { max: 160, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/ });
    for (const [k, v] of Object.entries(changes)) await setSetting(c.env, k, v);
    await auditNow(c.env, u.id, "settings.changed", "system", changes, c.ip);
    if (changes.bank_json) await notifyStaff(c.env, c, "system", "⚠️ تغيّر حساب استلام المدفوعات", `بواسطة ${u.name}. تأكد أن التغيير مقصود`, "/settings");
    return json({ ok: true, changes });
  });

  r.on("GET", "/api/admin/devices", async (c) => {
    const u = await requireStaff(c);
    const rows = await all(c.env, "SELECT endpoint, ua, prefs_json, created_at, last_ok_at FROM push_subs WHERE user_id = ? ORDER BY created_at DESC", u.id);
    return json({ ok: true, items: rows.map((d) => ({ ...d, prefs: parse(d.prefs_json), prefs_json: undefined })) });
  });
}

// ---------------------------------------------------------------- helpers
async function approve(c, u, v, it, reason, featured) {
  const meta = parse(v.meta_json);
  const prevCurrent = it.current_version_id;
  const t = now();
  const search = normalizeAr([meta.title, meta.summary, meta.description?.slice(0, 2000), meta.book?.author, it.slug].filter(Boolean).join(" "));
  const ops = [
    stmt(c.env, "UPDATE versions SET stage = 'approved', reviewer_id = ?, decision_reason = ?, decided_at = ?, published_at = ?, claimed_by = NULL WHERE id = ?", u.id, reason || null, t, t, v.id),
    stmt(c.env, "UPDATE versions SET stage = 'superseded' WHERE item_id = ? AND stage = 'approved' AND id != ?", it.id, v.id),
    stmt(c.env, `UPDATE items SET title = ?, category = ?, summary = ?, description = ?, price = ?, age_rating = ?, disclosures_json = ?, book_json = ?, video_url = ?, icon_key = ?,
      status = 'published', current_version_id = ?, package_name = COALESCE(package_name, ?), cert_sha256 = COALESCE(cert_sha256, ?), search_text = ?, featured = MAX(featured, ?),
      published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?`,
      meta.title || it.title, meta.category || it.category, meta.summary || "", meta.description || "", meta.price || 0, meta.age || "4+", JSON.stringify(meta.disclosures || {}),
      JSON.stringify(meta.book || {}), meta.video || null, meta.icon || null, v.id, v.package_name, v.cert_sha256, search, featured ? 1 : 0, t, t, it.id),
    stmt(c.env, "DELETE FROM media WHERE item_id = ? AND kind = 'shot'", it.id),
    ...(meta.shots || []).map((k, n) => stmt(c.env, "INSERT INTO media (id, item_id, kind, key, sort) VALUES (?, ?, 'shot', ?, ?)", id("m"), it.id, k, n)),
    audit(c.env, u.id, "review.approved", `version:${v.id}`, { reason, risk: v.risk, featured }, c.ip),
  ];
  await batch(c.env, ops);
  try { await afterPublish(c.env, c, it, meta, !!it.published_at && it.status === "published"); } catch (e) { console.error("afterPublish", e); }
  const email = (await one(c.env, "SELECT email FROM users WHERE id = ?", it.publisher_id)).email;
  await notifyUser(c.env, c, it.publisher_id, "review.approved", `🎉 نُشر «${meta.title || it.title}»`, prevCurrent ? "الإصدار الجديد متاح الآن للمستخدمين" : "عملك منشور الآن في سوق بشرى", `/${it.type}/${it.slug}`, { email });
  // Tell people who own/downloaded it that an update is out.
  if (prevCurrent) {
    const owners = await all(c.env, "SELECT DISTINCT user_id FROM (SELECT user_id FROM entitlements WHERE item_id = ? AND revoked_at IS NULL UNION SELECT user_key AS user_id FROM downloads WHERE item_id = ? AND user_key NOT LIKE 'ip:%') LIMIT 2000", it.id, it.id);
    for (const o of owners) await notifyUser(c.env, c, o.user_id, "item.update", `تحديث جديد: «${meta.title || it.title}»`, v.release_notes ? v.release_notes.slice(0, 140) : "إصدار جديد مفحوص ومتاح", `/${it.type}/${it.slug}`);
  }
}

async function setItemStatus(c, u, itemId, status, reason, { refund = false } = {}) {
  const it = await one(c.env, "SELECT * FROM items WHERE id = ?", itemId);
  if (!it) throw notFound();
  if (it.publisher_id === u.id) throw forbidden("لا تغيّر حالة عملك");
  if (status === "published" && !it.current_version_id) throw bad("لا يوجد إصدار معتمد");
  await batch(c.env, [stmt(c.env, "UPDATE items SET status = ?, updated_at = ? WHERE id = ?", status, now(), it.id), audit(c.env, u.id, `item.${status}`, `item:${it.id}`, { reason, refund }, c.ip)]);
  const email = (await one(c.env, "SELECT email FROM users WHERE id = ?", it.publisher_id)).email;
  await notifyUser(c.env, c, it.publisher_id, `item.${status}`, status === "published" ? `أُعيد نشر «${it.title}»` : `أُوقف «${it.title}»`, reason, "/publisher", { email });
  if (status !== "published") {
    const holders = await all(c.env, "SELECT DISTINCT user_id FROM (SELECT user_id FROM entitlements WHERE item_id = ? UNION SELECT user_key AS user_id FROM downloads WHERE item_id = ? AND user_key NOT LIKE 'ip:%') LIMIT 5000", it.id, it.id);
    for (const h of holders) await notifyUser(c.env, c, h.user_id, "item.pulled", `تنبيه بشأن «${it.title}»`, `أوقفنا هذا العمل: ${reason}. ${refund ? "سنعيد المبلغ لمن اشتراه خلال مدة الحماية. " : ""}ننصحك بإزالته من جهازك إن كان تطبيقاً.`, "/account/library");
    if (refund) {
      const s = await settings(c.env);
      const orders = await all(c.env, "SELECT * FROM orders WHERE item_id = ? AND status = 'paid' AND paid_at > ?", it.id, now() - Number(s.hold_days) * DAY);
      for (const o of orders) {
        await batch(c.env, [
          stmt(c.env, "INSERT INTO refunds (id, order_id, user_id, reason, details, status, decided_by, decision, created_at, decided_at) VALUES (?, ?, ?, 'other', ?, 'approved', ?, ?, ?, ?)", id("rf"), o.id, o.user_id, "استرداد تلقائي بعد إيقاف العمل", u.id, reason, now(), now()),
          stmt(c.env, "UPDATE orders SET status = 'refunded' WHERE id = ?", o.id),
          stmt(c.env, "UPDATE entitlements SET revoked_at = ? WHERE user_id = ? AND (order_id = ? OR item_id = ?)", now(), o.user_id, o.id, o.item_id),
          stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'refund', ?, ?, ?, ?, ?)", id("l"), o.publisher_id, -o.amount, o.id, now(), "استرداد تلقائي", now()),
          stmt(c.env, "INSERT INTO ledger (id, publisher_id, kind, amount, order_id, available_at, note, created_at) VALUES (?, ?, 'refund_commission', ?, ?, ?, ?, ?)", id("l"), o.publisher_id, o.commission, o.id, now(), "إرجاع العمولة", now()),
        ]);
      }
      if (orders.length) await notifyStaff(c.env, c, "refund.new", `استرداد تلقائي لـ ${orders.length} مشترٍ`, `«${it.title}» — حوّل المبالغ يدوياً`, "/refunds?status=approved");
    }
  }
}

async function privateImage(c, key) {
  const obj = await c.env.FILES.get(key);
  if (!obj) throw notFound();
  return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType || "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } });
}

export async function deleteKycFiles(env, k) {
  const files = parse(k.files_json, []);
  if (files.length) await env.FILES.delete(files);
  await run(env, "UPDATE kyc_cases SET files_deleted_at = ?, files_json = '[]' WHERE id = ?", now(), k.id);
  await auditNow(env, null, "kyc.files_deleted", `kyc:${k.id}`, { n: files.length });
}

function diffMeta(it, meta) {
  const out = [];
  if (meta.title && meta.title !== it.title) out.push(["الاسم", it.title, meta.title]);
  if ((meta.price || 0) !== it.price) out.push(["السعر", it.price, meta.price || 0]);
  if (meta.category && meta.category !== it.category) out.push(["الفئة", it.category, meta.category]);
  if ((meta.description || "") !== it.description) out.push(["الوصف", `${it.description.length} حرفاً`, `${(meta.description || "").length} حرفاً`]);
  if ((meta.icon || null) !== it.icon_key) out.push(["الأيقونة", "قديمة", "جديدة"]);
  return out;
}

export async function badges(env) {
  const r = await one(env, `SELECT
    (SELECT COUNT(*) FROM versions WHERE stage = 'human_review') AS reviews,
    (SELECT COUNT(*) FROM versions WHERE stage = 'human_review' AND risk = 'red') AS reviews_red,
    (SELECT COUNT(*) FROM versions WHERE stage = 'scanning') AS scanning,
    (SELECT COUNT(*) FROM kyc_cases WHERE status = 'pending') AS kyc,
    (SELECT COUNT(*) FROM orders WHERE status IN ('awaiting_verification','needs_review')) AS payments,
    (SELECT COUNT(*) FROM refunds WHERE status = 'open') AS refunds,
    (SELECT COUNT(*) FROM payouts WHERE status IN ('requested','approved_once','approved')) AS payouts,
    (SELECT COUNT(*) FROM reports WHERE status = 'open') AS reports,
    (SELECT COUNT(*) FROM tickets WHERE status = 'open') AS tickets`);
  const s = await settings(env);
  r.downloadsOff = s.emergency_downloads_off === "1";
  return r;
}

export async function overview(env, days) {
  const since = now() - days * DAY;
  const s = await settings(env);
  const sla = Number(s.review_sla_hours) * H;
  const k = await one(env, `SELECT
    (SELECT COUNT(*) FROM items WHERE status = 'published') AS published,
    (SELECT COUNT(*) FROM items WHERE status = 'published' AND published_at > ?1) AS published_new,
    (SELECT COUNT(*) FROM publishers WHERE status = 'verified') AS publishers,
    (SELECT COUNT(*) FROM publishers WHERE verified_at > ?1) AS publishers_new,
    (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS users_new,
    (SELECT COUNT(*) FROM users) AS users,
    (SELECT COUNT(*) FROM versions WHERE submitted_at > ?1) AS submissions,
    (SELECT COALESCE(SUM(amount),0) FROM orders WHERE status = 'paid' AND paid_at > ?1) AS sales,
    (SELECT COALESCE(SUM(commission),0) FROM orders WHERE status = 'paid' AND paid_at > ?1) AS commission,
    (SELECT COUNT(*) FROM orders WHERE status = 'paid' AND paid_at > ?1) AS orders,
    (SELECT COALESCE(SUM(amount),0) FROM orders WHERE status = 'refunded' AND paid_at > ?1) AS refunded,
    (SELECT COUNT(*) FROM downloads WHERE created_at > ?1) AS downloads,
    (SELECT AVG((decided_at - submitted_at) / 3600000.0) FROM versions WHERE decided_at > ?1 AND stage IN ('approved','superseded','rejected','changes_requested')) AS avg_review_h,
    (SELECT COUNT(*) FROM versions WHERE stage = 'human_review' AND submitted_at < ?2) AS sla_breached,
    (SELECT COALESCE(SUM(amount),0) FROM ledger WHERE available_at > ?3) AS held,
    (SELECT COALESCE(SUM(amount),0) FROM payouts WHERE status = 'paid' AND decided_at > ?1) AS paid_out`, since, now() - sla, now());
  const day = (col) => `strftime('%Y-%m-%d', ${col} / 1000, 'unixepoch')`;
  const subs = await all(env, `SELECT ${day("submitted_at")} AS d, COUNT(*) AS n FROM versions WHERE submitted_at > ? GROUP BY d`, since);
  const appr = await all(env, `SELECT ${day("decided_at")} AS d, SUM(CASE WHEN stage IN ('approved','superseded') THEN 1 ELSE 0 END) AS a, SUM(CASE WHEN stage IN ('rejected','auto_rejected') THEN 1 ELSE 0 END) AS r FROM versions WHERE decided_at > ? GROUP BY d`, since);
  const sales = await all(env, `SELECT ${day("paid_at")} AS d, SUM(amount) AS v, SUM(commission) AS c FROM orders WHERE status IN ('paid','refunded') AND paid_at > ? GROUP BY d`, since);
  const dls = await all(env, `SELECT day AS d, COUNT(*) AS n FROM downloads WHERE created_at > ? GROUP BY d`, since);
  const dates = [];
  for (let t = since + DAY; t <= now() + 1; t += DAY) dates.push(new Date(t).toISOString().slice(0, 10));
  const pick = (rows, key, f = "n") => dates.map((d) => Number((rows.find((r) => r.d === d) || {})[f] || 0));
  const decisions = await one(env, `SELECT SUM(CASE WHEN stage IN ('approved','superseded') THEN 1 ELSE 0 END) AS approved, SUM(CASE WHEN stage = 'changes_requested' THEN 1 ELSE 0 END) AS changes,
    SUM(CASE WHEN stage = 'rejected' THEN 1 ELSE 0 END) AS rejected, SUM(CASE WHEN stage = 'auto_rejected' THEN 1 ELSE 0 END) AS auto FROM versions WHERE submitted_at > ?`, since);
  const risk = await one(env, "SELECT SUM(CASE WHEN risk = 'green' THEN 1 ELSE 0 END) AS green, SUM(CASE WHEN risk = 'yellow' THEN 1 ELSE 0 END) AS yellow, SUM(CASE WHEN risk = 'red' THEN 1 ELSE 0 END) AS red FROM versions WHERE submitted_at > ?", since);
  const byType = await all(env, `SELECT i.type, COUNT(DISTINCT i.id) AS items, (SELECT COUNT(*) FROM downloads d JOIN items x ON x.id = d.item_id WHERE x.type = i.type AND d.created_at > ?1) AS downloads,
    (SELECT COALESCE(SUM(o.amount),0) FROM orders o JOIN items x ON x.id = o.item_id WHERE x.type = i.type AND o.status = 'paid' AND o.paid_at > ?1) AS sales FROM items i WHERE i.status = 'published' GROUP BY i.type`, since);
  const topDl = await all(env, `SELECT i.title, i.type, i.slug, i.icon_key, COUNT(*) AS n FROM downloads d JOIN items i ON i.id = d.item_id WHERE d.created_at > ? GROUP BY i.id ORDER BY n DESC LIMIT 7`, since);
  const topRev = await all(env, `SELECT i.title, i.type, i.slug, i.icon_key, SUM(o.amount) AS v, COUNT(*) AS n FROM orders o JOIN items i ON i.id = o.item_id WHERE o.status = 'paid' AND o.paid_at > ? GROUP BY i.id ORDER BY v DESC LIMIT 7`, since);
  const topStores = await all(env, `SELECT p.store_name, p.slug, COUNT(DISTINCT i.id) AS items, COALESCE(SUM(i.downloads),0) AS downloads FROM publishers p JOIN items i ON i.publisher_id = p.user_id AND i.status = 'published' GROUP BY p.user_id ORDER BY downloads DESC LIMIT 6`);
  const byCat = await all(env, `SELECT c.name_ar AS name, c.type, COUNT(*) AS n FROM items i JOIN categories c ON c.slug = i.category WHERE i.status = 'published' GROUP BY c.slug ORDER BY n DESC LIMIT 8`);
  const queue = await all(env, `SELECT v.id, v.risk, v.submitted_at, i.title, i.type, p.store_name FROM versions v JOIN items i ON i.id = v.item_id JOIN publishers p ON p.user_id = i.publisher_id WHERE v.stage = 'human_review' ORDER BY v.submitted_at ASC LIMIT 6`);
  const feed = await all(env, "SELECT kind, title, body, url, created_at FROM notifications WHERE user_id IS NULL ORDER BY created_at DESC LIMIT 12");
  const findings = await all(env, `SELECT json_extract(f.value, '$.code') AS code, json_extract(f.value, '$.level') AS level, COUNT(*) AS n FROM versions v, json_each(json_extract(v.scan_json, '$.findings')) f
    WHERE v.submitted_at > ? AND json_extract(f.value, '$.level') IN ('red','yellow') GROUP BY code, level ORDER BY n DESC LIMIT 8`, since);
  // Same numbers for the previous period of equal length, so every KPI says
  // what it is compared to (no "great month!" without a number).
  const p0 = since - days * DAY;
  const prev = await one(env, `SELECT
    (SELECT COALESCE(SUM(amount),0) FROM orders WHERE status = 'paid' AND paid_at > ?1 AND paid_at <= ?2) AS sales,
    (SELECT COALESCE(SUM(commission),0) FROM orders WHERE status = 'paid' AND paid_at > ?1 AND paid_at <= ?2) AS commission,
    (SELECT COUNT(*) FROM orders WHERE status = 'paid' AND paid_at > ?1 AND paid_at <= ?2) AS orders,
    (SELECT COUNT(*) FROM downloads WHERE created_at > ?1 AND created_at <= ?2) AS downloads,
    (SELECT COUNT(*) FROM versions WHERE submitted_at > ?1 AND submitted_at <= ?2) AS submissions,
    (SELECT AVG((decided_at - submitted_at) / 3600000.0) FROM versions WHERE decided_at > ?1 AND decided_at <= ?2 AND stage IN ('approved','superseded','rejected','changes_requested')) AS avg_review_h,
    (SELECT COALESCE(SUM(amount),0) FROM orders WHERE status = 'refunded' AND paid_at > ?1 AND paid_at <= ?2) AS refunded,
    (SELECT COUNT(*) FROM users WHERE created_at > ?1 AND created_at <= ?2) AS users_new`, p0, since);
  // The biggest day in each series, with the item that made it, so a jump in
  // a chart comes with one line saying what moved it.
  const peakOf = async (table, dateCol, valueSql, where) => {
    const top = await one(env, `SELECT strftime('%Y-%m-%d', ${dateCol} / 1000, 'unixepoch') AS d, ${valueSql} AS v FROM ${table} WHERE ${where} AND ${dateCol} > ? GROUP BY d ORDER BY v DESC LIMIT 1`, since);
    if (!top || !top.v) return null;
    const item = await one(env, `SELECT i.title, ${valueSql} AS v FROM ${table} x JOIN items i ON i.id = x.item_id WHERE ${where.replace(/\b(status|paid_at|created_at)\b/g, "x.$1")} AND strftime('%Y-%m-%d', x.${dateCol} / 1000, 'unixepoch') = ? GROUP BY i.id ORDER BY v DESC LIMIT 1`, top.d);
    return { date: top.d, value: top.v, item: item ? item.title : null, itemValue: item ? item.v : 0 };
  };
  const peaks = {
    sales: await peakOf("orders", "paid_at", "SUM(amount)", "status IN ('paid','refunded')"),
    downloads: await peakOf("downloads", "created_at", "COUNT(*)", "1=1"),
  };
  // Launch checklist: what a new market still has to do, each with a button.
  const bank = parse(s.bank_json);
  const team = await one(env, "SELECT COUNT(*) AS n FROM users WHERE role IN ('content_reviewer','kyc_reviewer','finance','sysadmin')");
  const launch = [
    { key: "bank", done: !!(bank.account && bank.holder), url: "/settings" },
    { key: "team", done: team.n >= 2, url: "/team" },
    { key: "publisher", done: k.publishers > 0, url: "/kyc" },
    { key: "item", done: k.published > 0, url: "/review" },
    { key: "email", done: !!env.RESEND_API_KEY, url: "/settings" },
    { key: "malware", done: !!env.VT_API_KEY, url: "/settings" },
  ];
  return {
    days, kpi: k, prev, peaks, launch, badges: await badges(env), sla_hours: Number(s.review_sla_hours), commission_pct: Number(s.commission_pct),
    commission_next: s.commission_next ? { pct: Number(s.commission_next), at: Number(s.commission_next_at) } : null,
    series: { dates, submissions: pick(subs), approved: pick(appr, 0, "a"), rejected: pick(appr, 0, "r"), sales: pick(sales, 0, "v"), commission: pick(sales, 0, "c"), downloads: pick(dls) },
    decisions, risk, byType, byCat,
    top: { downloads: topDl.map((x) => ({ ...x, icon: mediaUrl(x.icon_key) })), revenue: topRev.map((x) => ({ ...x, icon: mediaUrl(x.icon_key) })), stores: topStores },
    queue: queue.map((q) => ({ ...q, due_at: q.submitted_at + sla })), feed, findings,
  };
}
