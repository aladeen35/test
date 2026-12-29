// Trust: a security report for the apps on a phone, book fingerprints against
// plagiarism (MinHash computed by the reviewer's browser), and fraud signals.
import { one, all, run, now, limit, batch, stmt, audit, parse } from "../lib/db.js";
import { json, body, bad, notFound, HttpError, forbidden } from "../lib/http.js";
import { requireStaff, STAFF_ROLES } from "../lib/auth.js";

export function trustRoutes(r) {
  // The Android app sends the store apps installed on the phone (never the full list).
  r.on("POST", "/api/v1/security-report", async (c) => {
    if (!(await limit(c.env, `sec:${c.ip}`, 60, 3600e3))) throw new HttpError(429, "طلبات كثيرة");
    const b = await body(c.request, 200_000);
    const apps = (Array.isArray(b.apps) ? b.apps : []).slice(0, 400).filter((a) => a && /^[\w.]{3,200}$/.test(a.package || ""));
    if (!apps.length) return json({ ok: true, checked: 0, issues: [], ok_count: 0 });
    const rows = await all(c.env, `SELECT i.id, i.slug, i.type, i.title, i.status, i.package_name, i.cert_sha256, v.version_code, v.version_name FROM items i
      LEFT JOIN versions v ON v.id = i.current_version_id WHERE i.listing IS NULL AND i.package_name IN (${apps.map(() => "?").join(",")})`, ...apps.map((a) => a.package));
    const issues = [];
    let okCount = 0;
    for (const x of rows) {
      const a = apps.find((y) => y.package === x.package_name);
      const base = { package: x.package_name, title: x.title, url: x.status === "published" ? `/${x.type}/${x.slug}` : null };
      if (["suspended", "removed"].includes(x.status)) issues.push({ ...base, level: "red", code: "pulled", ar: "أوقفه السوق بعد بلاغ أو فحص — ننصح بإزالته" });
      else if (a.cert && x.cert_sha256 && String(a.cert).toUpperCase() !== x.cert_sha256) issues.push({ ...base, level: "red", code: "foreign", ar: "النسخة المثبتة موقّعة بمفتاح غير مفتاح الناشر المعتمد — أزلها وثبّت من السوق" });
      else if (x.version_code && Number(a.versionCode) < x.version_code) issues.push({ ...base, level: "yellow", code: "outdated", ar: `إصدار أحدث مفحوص متاح (${x.version_name || x.version_code})` });
      else okCount++;
    }
    return json({ ok: true, checked: rows.length, ok_count: okCount, issues, at: now() });
  });
}

export function trustAdminRoutes(r) {
  // ---------------------------------------------------------------- book fingerprints
  r.on("POST", "/api/admin/reviews/:vid/print", async (c) => {
    const u = await requireStaff(c, "content");
    const b = await body(c.request, 100_000);
    const v = await one(c.env, "SELECT v.id, v.item_id, i.publisher_id, i.type FROM versions v JOIN items i ON i.id = v.item_id WHERE v.id = ?", c.params.vid);
    if (!v || v.type !== "book") throw notFound();
    const sig = Array.isArray(b.sig) ? b.sig.map((x) => Number(x) >>> 0) : [];
    if (sig.length !== 128) throw bad("بصمة غير صالحة");
    const words = Math.max(0, Math.min(10_000_000, Number(b.words) || 0));
    const others = await all(c.env, `SELECT bp.sig, bp.item_id, bp.publisher_id, i.title, i.slug, i.status, p.store_name FROM book_prints bp JOIN items i ON i.id = bp.item_id
      JOIN publishers p ON p.user_id = bp.publisher_id WHERE bp.item_id != ? LIMIT 5000`, v.item_id);
    const matches = [];
    for (const o of others) {
      const s2 = parse(o.sig, []);
      let eq = 0;
      for (let i = 0; i < 128; i++) if (s2[i] === sig[i]) eq++;
      const sim = Math.round((eq / 128) * 100);
      if (sim >= 30) matches.push({ title: o.title, store: o.store_name, slug: o.slug, status: o.status, similarity: sim, samePublisher: o.publisher_id === v.publisher_id });
    }
    matches.sort((a, b2) => b2.similarity - a.similarity);
    const top = matches.slice(0, 5);
    await batch(c.env, [
      stmt(c.env, `INSERT INTO book_prints (version_id, item_id, publisher_id, sig, words, match_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(version_id) DO UPDATE SET sig = excluded.sig, words = excluded.words, match_json = excluded.match_json, created_by = excluded.created_by, created_at = excluded.created_at`,
        v.id, v.item_id, v.publisher_id, JSON.stringify(sig), words, JSON.stringify(top), u.id, now()),
      audit(c.env, u.id, "book.print", `version:${v.id}`, { words, top: top[0] ? top[0].similarity : 0 }, c.ip),
    ]);
    return json({ ok: true, words, matches: top });
  });
  r.on("GET", "/api/admin/reviews/:vid/print", async (c) => {
    await requireStaff(c, "content");
    const p = await one(c.env, "SELECT words, match_json, created_at FROM book_prints WHERE version_id = ?", c.params.vid);
    return json({ ok: true, print: p ? { words: p.words, matches: parse(p.match_json, []), at: p.created_at } : null });
  });

  // ---------------------------------------------------------------- fraud signals
  r.on("GET", "/api/admin/fraud", async (c) => {
    await requireStaff(c, "finance");
    const since = now() - 30 * 86400e3;
    const staff = STAFF_ROLES.map((x) => `'${x}'`).join(",");
    const people = new Map();
    const add = (uid, name, email, score, sig) => {
      if (!uid) return;
      const p = people.get(uid) || { id: uid, name, email, score: 0, signals: [] };
      p.score += score; p.signals.push(sig); people.set(uid, p);
    };
    for (const x of await all(c.env, `SELECT u.id, u.name, u.email, COUNT(r.id) AS refunds, (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.status IN ('paid','refunded')) AS bought
      FROM refunds r JOIN users u ON u.id = r.user_id WHERE r.status = 'approved' GROUP BY u.id HAVING refunds >= 2`))
      add(x.id, x.name, x.email, 20 + x.refunds * 10 + (x.bought && x.refunds / x.bought >= 0.5 ? 20 : 0), `${x.refunds} استرداد من ${x.bought} شراء`);
    for (const x of await all(c.env, `SELECT a.actor_id, u.name, u.email, COUNT(*) AS n FROM audit_log a JOIN users u ON u.id = a.actor_id WHERE a.action IN ('order.duplicate_ref') AND a.created_at > ? GROUP BY a.actor_id`, since))
      add(x.actor_id, x.name, x.email, 35 * x.n, `${x.n} محاولة برقم عملية مستخدم سابقاً`);
    for (const x of await all(c.env, `SELECT o.user_id, u.name, u.email, COUNT(*) AS n FROM orders o JOIN users u ON u.id = o.user_id WHERE o.status = 'needs_review' OR (o.note LIKE 'المبلغ المستلم%') GROUP BY o.user_id`))
      add(x.user_id, x.name, x.email, 15 * x.n, `${x.n} تحويل بمبلغ لا يطابق`);
    for (const x of await all(c.env, `SELECT t.user_id, u.name, u.email, COUNT(*) AS n FROM audit_log a JOIN topups t ON a.target = 'topup:' || t.id JOIN users u ON u.id = t.user_id WHERE a.action = 'topup.rejected' GROUP BY t.user_id HAVING n >= 2`))
      add(x.user_id, x.name, x.email, 15 * x.n, `${x.n} شحن محفظة مرفوض`);
    for (const x of await all(c.env, `SELECT o.user_id, u.name, u.email, COUNT(*) AS n FROM orders o JOIN users u ON u.id = o.user_id WHERE o.ocr_json LIKE '%"dup":"%' GROUP BY o.user_id`))
      add(x.user_id, x.name, x.email, 40 * x.n, `${x.n} إيصال برقم عملية موجود في طلب آخر`);
    // Several accounts on one IP (excluding staff), and fresh accounts that only use free codes.
    const ips = await all(c.env, `SELECT s.ip, COUNT(DISTINCT s.user_id) AS n, GROUP_CONCAT(DISTINCT s.user_id) AS ids FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.created_at > ? AND s.ip IS NOT NULL AND u.role NOT IN (${staff}) GROUP BY s.ip HAVING n >= 4 ORDER BY n DESC LIMIT 20`, since);
    for (const ip of ips) for (const uid of String(ip.ids).split(",").slice(0, 20)) {
      const u = await one(c.env, "SELECT name, email FROM users WHERE id = ?", uid);
      add(uid, u?.name, u?.email, 8, `${ip.n} حسابات من عنوان واحد`);
    }
    for (const x of await all(c.env, `SELECT cu.user_id, u.name, u.email, COUNT(*) AS n FROM coupon_uses cu JOIN coupons k ON k.code = cu.code JOIN users u ON u.id = cu.user_id
      WHERE k.kind = 'free' AND u.created_at > ? GROUP BY cu.user_id HAVING n >= 3`, since))
      add(x.user_id, x.name, x.email, 10 * x.n, `${x.n} كود مجاني من حساب جديد`);
    // Review bombing: 1-star reviews from accounts younger than two days.
    const bombs = await all(c.env, `SELECT r.item_id, i.title, COUNT(*) AS n FROM reviews r JOIN users u ON u.id = r.user_id JOIN items i ON i.id = r.item_id
      WHERE r.rating = 1 AND r.created_at - u.created_at < 2 * 86400000 AND r.created_at > ? GROUP BY r.item_id HAVING n >= 3`, since);
    const list = [...people.values()].map((p) => ({ ...p, level: p.score >= 60 ? "red" : p.score >= 30 ? "yellow" : "green" })).sort((a, b2) => b2.score - a.score).slice(0, 100);
    return json({ ok: true, people: list, sharedIps: ips.map((x) => ({ accounts: x.n })), reviewBombs: bombs });
  });
}
