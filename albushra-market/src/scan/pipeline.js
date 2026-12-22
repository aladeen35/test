// Stage 1-2 of the review pipeline (quarantine + automated security scan).
// Runs after a publisher submits a version, again on demand from the admin
// app, and periodically for published versions (new malware signatures).
import { one, run, now, parse, audit, batch, stmt } from "../lib/db.js";
import { sha256Stream } from "../lib/crypto.js";
import { analyzeApk } from "./apk.js";
import { analyzePdf } from "./pdf.js";
import { analyzeAudio } from "./audio.js";
import { r2Reader } from "./zip.js";
import { notifyStaff, notifyUser } from "../lib/notify.js";

// Findings that stop a submission without wasting a reviewer's time.
const HARD_FAIL = new Set(["not_apk", "not_pdf", "cert_changed", "package_changed", "package_taken", "blocked_file", "blocked_cert", "malware", "pirated_copy", "version_not_higher", "unsigned", "no_package"]);

export async function scanVersion(env, ctx, versionId, { rescan = false } = {}) {
  const v = await one(env, "SELECT * FROM versions WHERE id = ?", versionId);
  if (!v || !v.file_key) return null;
  const item = await one(env, "SELECT * FROM items WHERE id = ?", v.item_id);
  if (!rescan) await run(env, "UPDATE versions SET stage = 'scanning' WHERE id = ?", v.id);
  const findings = [];
  const add = (level, code, ar) => findings.push({ level, code, ar });
  let report = {};
  try {
    const head = await env.FILES.head(v.file_key);
    if (!head) throw new Error("الملف غير موجود في التخزين");
    const size = head.size;
    const obj = await env.FILES.get(v.file_key);
    const sha = await sha256Stream(obj.body);
    const magic = await r2Reader(env.FILES, v.file_key)(0, 8);
    const isZip = magic[0] === 0x50 && magic[1] === 0x4b;
    const isPdf = String.fromCharCode(...magic.subarray(0, 5)) === "%PDF-";

    const isMp3 = (magic[0] === 0x49 && magic[1] === 0x44 && magic[2] === 0x33) || (magic[0] === 0xff && (magic[1] & 0xe0) === 0xe0);
    if (item.type === "book" && v.file_key.endsWith(".mp3")) {
      if (!isMp3) add("red", "not_audio", "الملف ليس MP3 حقيقياً (نوعه الحقيقي لا يطابق امتداده)");
      else {
        report = await analyzeAudio(r2Reader(env.FILES, v.file_key), size);
        findings.push(...report.findings);
      }
    } else if (item.type === "book") {
      if (!isPdf) add("red", "not_pdf", "الملف ليس PDF حقيقياً (نوعه الحقيقي لا يطابق امتداده)");
      else {
        report = await analyzePdf((await env.FILES.get(v.file_key)).body, size);
        findings.push(...report.findings);
      }
    } else {
      if (!isZip) add("red", "not_apk", "الملف ليس APK حقيقياً");
      else {
        report = await analyzeApk(r2Reader(env.FILES, v.file_key), size);
        findings.push(...report.findings);
      }
    }

    // Blocklists and piracy: the same bytes published by someone else.
    if (await one(env, "SELECT 1 FROM blocklist WHERE kind = 'file' AND value = ?", sha)) add("red", "blocked_file", "هذا الملف محظور سابقاً (برمجية ضارة أو مقرصن)");
    const twin = await one(env,
      `SELECT v.id, i.title, i.publisher_id FROM versions v JOIN items i ON i.id = v.item_id
       WHERE v.sha256 = ? AND v.id != ? AND i.publisher_id != ? LIMIT 1`, sha, v.id, item.publisher_id);
    if (twin) add("red", "pirated_copy", `نفس الملف مرفوع من ناشر آخر («${twin.title}») — اشتباه قرصنة`);

    let pkg = null, cert = null, vcode = null, vname = null;
    if (report.kind === "apk") {
      pkg = report.manifest.package;
      cert = report.signing.certSha256 || null;
      vcode = report.manifest.versionCode;
      vname = report.manifest.versionName;
      if (cert && (await one(env, "SELECT 1 FROM blocklist WHERE kind = 'cert' AND value = ?", cert))) add("red", "blocked_cert", "شهادة التوقيع محظورة (استُخدمت في برمجية ضارة)");
      if (pkg && (await one(env, "SELECT 1 FROM blocklist WHERE kind = 'package' AND value = ?", pkg))) add("red", "blocked_file", "اسم الحزمة محظور");
      // Continuity: protects users from app hijacking.
      if (item.package_name && pkg !== item.package_name) add("red", "package_changed", `اسم الحزمة تغيّر (${item.package_name} ← ${pkg})`);
      if (item.cert_sha256 && cert !== item.cert_sha256) add("red", "cert_changed", "بصمة التوقيع تختلف عن الإصدار المعتمد — اشتباه اختطاف التطبيق");
      if (!item.package_name && pkg) {
        const other = await one(env, "SELECT id, title FROM items WHERE package_name = ? AND id != ?", pkg, item.id);
        if (other) add("red", "package_taken", `اسم الحزمة مسجّل لعمل آخر («${other.title}»)`);
      }
      const prev = await one(env, "SELECT MAX(version_code) AS c FROM versions WHERE item_id = ? AND stage IN ('approved','superseded') AND id != ?", item.id, v.id);
      if (prev && prev.c && vcode && vcode <= prev.c) add("red", "version_not_higher", `رقم الإصدار (${vcode}) ليس أعلى من المنشور (${prev.c})`);
    }

    // Multi-engine malware verdict (optional VirusTotal key).
    const vt = await virusTotal(env, v.file_key, sha, size);
    if (vt) {
      report.virustotal = vt;
      if (vt.malicious >= 3) add("red", "malware", `${vt.malicious} محركات من ${vt.engines} اكتشفت برمجية ضارة`);
      else if (vt.malicious > 0 || vt.suspicious > 0) add("yellow", "av_flag", `${vt.malicious + vt.suspicious} محرك اشتبه بالملف من ${vt.engines}`);
      else if (vt.status === "clean") add("ok", "av_clean", `نظيف في ${vt.engines} محرك فحص`);
      else add("info", "av_pending", "الفحص متعدد المحركات قيد الانتظار، سيُحدَّث تلقائياً");
    } else add("info", "av_off", "الفحص متعدد المحركات غير مفعّل (أضف مفتاح VirusTotal)");

    const risk = findings.some((f) => f.level === "red") ? "red" : findings.some((f) => f.level === "yellow") ? "yellow" : "green";
    const hard = findings.filter((f) => f.level === "red" && HARD_FAIL.has(f.code));
    report.findings = findings;
    report.sha256 = sha;
    report.size = size;
    report.scannedAt = now();

    if (rescan) {
      await run(env, "UPDATE versions SET scan_json = ?, risk = ?, scanned_at = ? WHERE id = ?", JSON.stringify(report), risk, now(), v.id);
      if (risk === "red" && v.stage === "approved") {
        await notifyStaff(env, ctx, "rescan.alert", `إعادة الفحص: خطر في عمل منشور «${item.title}»`, findings.filter((f) => f.level === "red").map((f) => f.ar).join(" • "), `/review/${v.id}`);
      }
      return { risk, report };
    }

    const stage = hard.length ? "auto_rejected" : "human_review";
    await batch(env, [
      stmt(env, `UPDATE versions SET stage = ?, sha256 = ?, size = ?, package_name = ?, cert_sha256 = ?, version_code = COALESCE(?, version_code),
                 version_name = COALESCE(?, version_name), min_sdk = ?, target_sdk = ?, permissions_json = ?, scan_json = ?, risk = ?, scanned_at = ?,
                 decision_reason = ? WHERE id = ?`,
        stage, sha, size, pkg, cert, vcode, vname, report.manifest?.minSdk ?? null, report.manifest?.targetSdk ?? null,
        JSON.stringify(report.permissions || []), JSON.stringify(report), risk, now(),
        hard.length ? hard.map((f) => f.ar).join(" • ") : null, v.id),
      audit(env, null, "scan.done", `version:${v.id}`, { risk, stage, sha }),
    ]);
    if (stage === "auto_rejected") {
      await run(env, "UPDATE items SET status = CASE WHEN status = 'in_review' AND published_at IS NULL THEN (CASE WHEN prereg_status = 'approved' THEN 'coming_soon' ELSE 'draft' END) WHEN status = 'in_review' THEN 'published' ELSE status END WHERE id = ?", item.id);
      await notifyUser(env, ctx, item.publisher_id, "submission.auto_rejected", `رُفض «${item.title}» في الفحص الآلي`, hard.map((f) => f.ar).join(" • "), `/publisher#/releases/${v.id}`);
      if (hard.some((f) => ["malware", "blocked_file", "blocked_cert", "pirated_copy", "cert_changed"].includes(f.code))) {
        await notifyStaff(env, ctx, "submission.red", `رفض آلي خطير: «${item.title}»`, hard.map((f) => f.ar).join(" • "), `/review/${v.id}`);
      }
    } else {
      const label = { red: "🔴 خطر", yellow: "🟡 يحتاج انتباه", green: "🟢 سليم" }[risk];
      await notifyStaff(env, ctx, risk === "red" ? "submission.red" : "submission.new",
        `${item.type === "book" ? "كتاب" : item.type === "game" ? "لعبة" : "تطبيق"} جديد للمراجعة: «${item.title}»`,
        `${label} • ${findings.filter((f) => f.level === "red" || f.level === "yellow").length} ملاحظة • ${(size / 1048576).toFixed(1)} م.ب`, `/review/${v.id}`);
      await notifyUser(env, ctx, item.publisher_id, "submission.scanned", `«${item.title}» اجتاز الفحص الآلي`, "دخل طابور المراجعة البشرية", `/publisher#/releases/${v.id}`);
    }
    return { risk, stage, report };
  } catch (e) {
    console.error("scan failed", e);
    const f = [{ level: "red", code: "scan_error", ar: `تعذّر الفحص: ${String(e.message || e).slice(0, 200)}` }];
    await run(env, "UPDATE versions SET stage = ?, scan_json = ?, risk = 'red', scanned_at = ? WHERE id = ?",
      rescan ? v.stage : "human_review", JSON.stringify({ findings: f }), now(), v.id);
    if (!rescan) await notifyStaff(env, ctx, "submission.red", `تعذّر فحص «${item.title}» آلياً`, f[0].ar, `/review/${v.id}`);
    return { risk: "red", error: String(e.message || e) };
  }
}

async function virusTotal(env, key, sha, size) {
  if (!env.VT_API_KEY) return null;
  const h = { "x-apikey": env.VT_API_KEY };
  try {
    const r = await fetch(`https://www.virustotal.com/api/v3/files/${sha}`, { headers: h });
    if (r.ok) {
      const a = (await r.json()).data.attributes;
      const s = a.last_analysis_stats || {};
      const engines = Object.values(s).reduce((x, y) => x + y, 0);
      return { status: s.malicious || s.suspicious ? "flagged" : engines ? "clean" : "pending", malicious: s.malicious || 0, suspicious: s.suspicious || 0, engines, at: a.last_analysis_date || null };
    }
    if (r.status === 404 && size <= 32 * 1024 * 1024) {
      const obj = await env.FILES.get(key);
      const fd = new FormData();
      fd.append("file", new Blob([await obj.arrayBuffer()]), "upload.bin");
      const u = await fetch("https://www.virustotal.com/api/v3/files", { method: "POST", headers: h, body: fd });
      return { status: u.ok ? "pending" : "error", malicious: 0, suspicious: 0, engines: 0 };
    }
    return { status: r.status === 404 ? "too_large" : "error", malicious: 0, suspicious: 0, engines: 0 };
  } catch {
    return { status: "error", malicious: 0, suspicious: 0, engines: 0 };
  }
}
