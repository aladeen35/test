// Engagement and growth: wishlist, follows, review votes and replies, search
// suggestions, pre-registration, coupons, bundles, sponsored placements,
// app updates (for the Android store app) and licence tokens for paid apps.
import { one, all, run, now, limit, settings, audit, batch, stmt, parse, auditNow, normalizeAr } from "../lib/db.js";
import { json, body, str, bad, notFound, HttpError, int, forbidden, redirect } from "../lib/http.js";
import { requireUser, requireStaff } from "../lib/auth.js";
import { id, b64url, unb64url, te } from "../lib/crypto.js";
import { notifyStaff, notifyUser } from "../lib/notify.js";
import { mediaUrl } from "../lib/files.js";
import { card, CARD_SQL } from "../lib/catalog.js";

const DAY = 86400e3;
const CODE = /^[A-Z0-9][A-Z0-9_-]{3,23}$/;

export function engageRoutes(r) {
  // ---------------------------------------------------------------- wishlist & follows
  r.on("POST", "/api/wishlist/:item", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const it = await one(c.env, "SELECT id, price FROM items WHERE id = ? AND status IN ('published','coming_soon')", c.params.item);
    if (!it) throw notFound();
    if (b.on) await run(c.env, "INSERT OR IGNORE INTO wishlist (user_id, item_id, price_seen, created_at) VALUES (?, ?, ?, ?)", u.id, it.id, it.price, now());
    else await run(c.env, "DELETE FROM wishlist WHERE user_id = ? AND item_id = ?", u.id, it.id);
    return json({ ok: true, on: !!b.on });
  });
  r.on("POST", "/api/follow/:pub", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const p = await one(c.env, "SELECT user_id FROM publishers WHERE user_id = ? AND status = 'verified'", c.params.pub);
    if (!p) throw notFound();
    if (p.user_id === u.id) throw bad("لا يمكنك متابعة متجرك");
    if (b.on) await run(c.env, "INSERT OR IGNORE INTO follows (user_id, publisher_id, created_at) VALUES (?, ?, ?)", u.id, p.user_id, now());
    else await run(c.env, "DELETE FROM follows WHERE user_id = ? AND publisher_id = ?", u.id, p.user_id);
    return json({ ok: true, on: !!b.on });
  });
  r.on("GET", "/api/me/state", async (c) => {
    if (!c.user) return json({ ok: true, user: false });
    const item = c.url.searchParams.get("item"), pub = c.url.searchParams.get("store");
    const out = { ok: true, user: true };
    if (item) {
      out.wish = !!(await one(c.env, "SELECT 1 FROM wishlist WHERE user_id = ? AND item_id = ?", c.user.id, item));
      out.prereg = !!(await one(c.env, "SELECT 1 FROM preregs WHERE user_id = ? AND item_id = ?", c.user.id, item));
      out.votes = (await all(c.env, "SELECT v.review_id FROM review_votes v JOIN reviews r ON r.id = v.review_id WHERE v.user_id = ? AND r.item_id = ?", c.user.id, item)).map((x) => x.review_id);
    }
    if (pub) out.follow = !!(await one(c.env, "SELECT 1 FROM follows WHERE user_id = ? AND publisher_id = ?", c.user.id, pub));
    return json(out);
  });
  r.on("GET", "/api/me/wishlist", async (c) => {
    const u = await requireUser(c);
    const rows = await all(c.env, `${CARD_SQL} JOIN wishlist w ON w.item_id = i.id AND w.user_id = ? WHERE i.status IN ('published','coming_soon') ORDER BY w.created_at DESC`, u.id);
    return json({ ok: true, items: rows.map(card) });
  });
  r.on("GET", "/api/me/following", async (c) => {
    const u = await requireUser(c);
    const rows = await all(c.env, `SELECT p.user_id, p.store_name, p.slug, p.logo_key, p.bio, (SELECT COUNT(*) FROM items i WHERE i.publisher_id = p.user_id AND i.status = 'published') AS items
      FROM follows f JOIN publishers p ON p.user_id = f.publisher_id WHERE f.user_id = ? ORDER BY f.created_at DESC`, u.id);
    return json({ ok: true, stores: rows.map((p) => ({ ...p, logo: mediaUrl(p.logo_key) })) });
  });

  // ---------------------------------------------------------------- reviews: helpful votes + publisher replies
  r.on("POST", "/api/reviews/:id/helpful", async (c) => {
    const u = await requireUser(c);
    const rv = await one(c.env, "SELECT id, user_id FROM reviews WHERE id = ? AND status = 'visible'", c.params.id);
    if (!rv) throw notFound();
    if (rv.user_id === u.id) throw bad("لا يمكنك التصويت لتقييمك");
    const had = await one(c.env, "SELECT 1 FROM review_votes WHERE review_id = ? AND user_id = ?", rv.id, u.id);
    await batch(c.env, had
      ? [stmt(c.env, "DELETE FROM review_votes WHERE review_id = ? AND user_id = ?", rv.id, u.id), stmt(c.env, "UPDATE reviews SET helpful = MAX(helpful - 1, 0) WHERE id = ?", rv.id)]
      : [stmt(c.env, "INSERT INTO review_votes (review_id, user_id, created_at) VALUES (?, ?, ?)", rv.id, u.id, now()), stmt(c.env, "UPDATE reviews SET helpful = helpful + 1 WHERE id = ?", rv.id)]);
    const n = await one(c.env, "SELECT helpful FROM reviews WHERE id = ?", rv.id);
    return json({ ok: true, on: !had, helpful: n.helpful });
  });
  r.on("GET", "/api/publisher/reviews", async (c) => {
    const u = await requireUser(c);
    const rows = await all(c.env, `SELECT r.id, r.rating, r.body, r.reply, r.reply_at, r.helpful, r.created_at, us.name, i.title, i.slug, i.type
      FROM reviews r JOIN items i ON i.id = r.item_id JOIN users us ON us.id = r.user_id WHERE i.publisher_id = ? AND r.status = 'visible' ORDER BY (r.reply IS NULL) DESC, r.created_at DESC LIMIT 200`, u.id);
    return json({ ok: true, reviews: rows });
  });
  r.on("POST", "/api/publisher/reviews/:id/reply", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const rv = await one(c.env, "SELECT r.id, r.user_id, i.title, i.slug, i.type, i.publisher_id FROM reviews r JOIN items i ON i.id = r.item_id WHERE r.id = ?", c.params.id);
    if (!rv || rv.publisher_id !== u.id) throw notFound();
    const text = str(b.body, { max: 1000, name: "الرد" });
    if (/https?:\/\/|www\./i.test(text)) throw bad("الروابط غير مسموحة في الردود");
    await batch(c.env, [stmt(c.env, "UPDATE reviews SET reply = ?, reply_at = ? WHERE id = ?", text || null, text ? now() : null, rv.id), audit(c.env, u.id, "review.reply", `review:${rv.id}`, {}, c.ip)]);
    if (text) await notifyUser(c.env, c, rv.user_id, "review.reply", `ردّ الناشر على تقييمك لـ«${rv.title}»`, text.slice(0, 140), `/${rv.type}/${rv.slug}#reviews`);
    return json({ ok: true });
  });

  // ---------------------------------------------------------------- search suggestions
  r.on("GET", "/api/suggest", async (c) => {
    const q = normalizeAr(c.url.searchParams.get("q") || "").slice(0, 40);
    if (q.length < 2) return json({ ok: true, items: [] });
    const rows = await searchItems(c.env, q, 6);
    return json({ ok: true, items: rows.map((x) => ({ title: x.title, url: x.url, icon: x.icon, store: x.store.name, type: x.type })) });
  });

  // ---------------------------------------------------------------- pre-registration
  r.on("POST", "/api/prereg/:item", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const it = await one(c.env, "SELECT id FROM items WHERE id = ? AND status = 'coming_soon'", c.params.item);
    if (!it) throw bad("التسجيل المسبق غير متاح لهذا العمل");
    if (b.on) {
      const ins = await run(c.env, "INSERT OR IGNORE INTO preregs (user_id, item_id, created_at) VALUES (?, ?, ?)", u.id, it.id, now());
      if (ins.meta?.changes) await run(c.env, "UPDATE items SET prereg_count = prereg_count + 1 WHERE id = ?", it.id);
    } else {
      const del = await run(c.env, "DELETE FROM preregs WHERE user_id = ? AND item_id = ?", u.id, it.id);
      if (del.meta?.changes) await run(c.env, "UPDATE items SET prereg_count = MAX(prereg_count - 1, 0) WHERE id = ?", it.id);
    }
    return json({ ok: true, on: !!b.on });
  });
  r.on("POST", "/api/publisher/items/:id/prereg", async (c) => {
    const u = await requireUser(c);
    const p = await one(c.env, "SELECT level, status FROM publishers WHERE user_id = ?", u.id);
    if (!p || p.level < 2 || p.status !== "verified") throw forbidden("التسجيل المسبق للمتاجر الموثّقة فقط");
    const it = await one(c.env, "SELECT * FROM items WHERE id = ? AND publisher_id = ?", c.params.id, u.id);
    if (!it) throw notFound();
    if (it.published_at) throw bad("العمل منشور مسبقاً");
    const v = await one(c.env, "SELECT meta_json FROM versions WHERE item_id = ? ORDER BY seq DESC LIMIT 1", it.id);
    const m = parse(v?.meta_json);
    if (!m.title || !m.description || m.description.length < 10 || !m.icon) throw bad("أكمل الاسم والوصف والأيقونة أولاً (تظهر في صفحة «قريباً»)");
    await batch(c.env, [stmt(c.env, "UPDATE items SET prereg_status = 'requested' WHERE id = ?", it.id), audit(c.env, u.id, "prereg.requested", `item:${it.id}`, {}, c.ip)]);
    await notifyStaff(c.env, c, "submission.new", `طلب تسجيل مسبق: «${m.title}»`, "صفحة «قريباً» تحتاج اعتماداً", "/prereg");
    return json({ ok: true });
  });

  // ---------------------------------------------------------------- coupons
  r.on("GET", "/api/publisher/coupons", async (c) => {
    const u = await requireUser(c);
    return json({ ok: true, coupons: await all(c.env, "SELECT c.*, i.title FROM coupons c LEFT JOIN items i ON i.id = c.item_id WHERE c.publisher_id = ? ORDER BY c.created_at DESC", u.id) });
  });
  r.on("POST", "/api/publisher/coupons", async (c) => {
    const u = await requireUser(c);
    const p = await one(c.env, "SELECT level FROM publishers WHERE user_id = ? AND status = 'verified'", u.id);
    if (!p || p.level < 3) throw forbidden("أكواد الخصم للبائعين الموثّقين (وسيلة استلام معتمدة)");
    const b = await body(c.request);
    const code = str(b.code, { min: 4, max: 24, name: "الكود" }).toUpperCase();
    if (!CODE.test(code)) throw bad("الكود: حروف إنجليزية وأرقام و- أو _ فقط (4–24)");
    const kind = ["percent", "amount", "free"].includes(b.kind) ? b.kind : null;
    if (!kind) throw bad("اختر نوع الخصم");
    const value = kind === "free" ? 100 : int(b.value, { min: 1, max: kind === "percent" ? 90 : 5_000_000, name: "قيمة الخصم" });
    let itemId = null;
    if (b.itemId) {
      const it = await one(c.env, "SELECT id FROM items WHERE id = ? AND publisher_id = ? AND price > 0", String(b.itemId), u.id);
      if (!it) throw bad("اختر عملاً مدفوعاً من أعمالك");
      itemId = it.id;
    }
    if (await one(c.env, "SELECT 1 FROM coupons WHERE code = ?", code)) throw bad("الكود مستخدم، اختر غيره");
    const days = int(b.days ?? 30, { min: 1, max: 365, name: "المدة" });
    await batch(c.env, [
      stmt(c.env, "INSERT INTO coupons (code, publisher_id, item_id, kind, value, max_uses, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", code, u.id, itemId, kind, value, int(b.maxUses ?? 100, { min: 1, max: 100000, name: "عدد الاستخدامات" }), now() + days * DAY, now()),
      audit(c.env, u.id, "coupon.created", `coupon:${code}`, { kind, value, itemId }, c.ip),
    ]);
    return json({ ok: true, code });
  });
  r.on("POST", "/api/publisher/coupons/:code/disable", async (c) => {
    const u = await requireUser(c);
    await run(c.env, "UPDATE coupons SET active = 0 WHERE code = ? AND publisher_id = ?", c.params.code, u.id);
    return json({ ok: true });
  });
  r.on("POST", "/api/coupons/check", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const target = await priceTarget(c.env, b);
    const q = await applyCoupon(c.env, u.id, target, b.code);
    return json({ ok: true, list: target.price, price: q.price, discount: q.discount, label: q.label });
  });

  // ---------------------------------------------------------------- bundles
  r.on("GET", "/api/publisher/bundles", async (c) => {
    const u = await requireUser(c);
    const rows = await all(c.env, "SELECT b.*, (SELECT COUNT(*) FROM bundle_items x WHERE x.bundle_id = b.id) AS n, (SELECT SUM(i.price) FROM bundle_items x JOIN items i ON i.id = x.item_id WHERE x.bundle_id = b.id) AS worth FROM bundles b WHERE b.publisher_id = ? ORDER BY b.created_at DESC", u.id);
    return json({ ok: true, bundles: rows });
  });
  r.on("POST", "/api/publisher/bundles", async (c) => {
    const u = await requireUser(c);
    const p = await one(c.env, "SELECT level FROM publishers WHERE user_id = ? AND status = 'verified'", u.id);
    if (!p || p.level < 3) throw forbidden("الحزم للبائعين الموثّقين (وسيلة استلام معتمدة)");
    const b = await body(c.request);
    const ids = [...new Set((Array.isArray(b.items) ? b.items : []).map(String))];
    if (ids.length < 2 || ids.length > 20) throw bad("الحزمة من 2 إلى 20 عملاً");
    const items = await all(c.env, `SELECT id, price FROM items WHERE publisher_id = ? AND status = 'published' AND id IN (${ids.map(() => "?").join(",")})`, u.id, ...ids);
    if (items.length !== ids.length) throw bad("كل أعمال الحزمة يجب أن تكون منشورة ومن متجرك");
    const worth = items.reduce((a, x) => a + x.price, 0);
    const price = int(b.price, { min: 200, max: 5_000_000, name: "سعر الحزمة" });
    if (worth && price >= worth) throw bad(`سعر الحزمة يجب أن يكون أقل من مجموع أسعارها (${worth})`);
    const title = str(b.title, { min: 3, max: 80, name: "اسم الحزمة" });
    const bid = id("b");
    let slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "bundle";
    if (slug.length < 3) slug = "bundle";
    slug = `${slug}-${bid.slice(-5)}`;
    await batch(c.env, [
      stmt(c.env, "INSERT INTO bundles (id, publisher_id, slug, title, description, price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", bid, u.id, slug, title, str(b.description, { max: 1000 }), price, now()),
      ...ids.map((x) => stmt(c.env, "INSERT INTO bundle_items (bundle_id, item_id) VALUES (?, ?)", bid, x)),
      audit(c.env, u.id, "bundle.created", `bundle:${bid}`, { price, items: ids.length }, c.ip),
    ]);
    return json({ ok: true, slug });
  });
  r.on("POST", "/api/publisher/bundles/:id/status", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    await run(c.env, "UPDATE bundles SET status = ? WHERE id = ? AND publisher_id = ?", b.active ? "active" : "hidden", c.params.id, u.id);
    return json({ ok: true });
  });

  // ---------------------------------------------------------------- sponsored placements
  r.on("GET", "/api/publisher/promotions", async (c) => {
    const u = await requireUser(c);
    const s = await settings(c.env);
    const rows = await all(c.env, "SELECT p.*, i.title FROM promotions p JOIN items i ON i.id = p.item_id WHERE p.publisher_id = ? ORDER BY p.created_at DESC LIMIT 50", u.id);
    return json({ ok: true, promotions: rows, prices: { banner: Number(s.promo_banner_day), search: Number(s.promo_search_day) }, bank: parse(s.bank_json) });
  });
  r.on("POST", "/api/publisher/promotions", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const it = await one(c.env, "SELECT id, title FROM items WHERE id = ? AND publisher_id = ? AND status = 'published'", String(b.itemId || ""), u.id);
    if (!it) throw bad("اختر عملاً منشوراً من أعمالك");
    const slot = ["banner", "search"].includes(b.slot) ? b.slot : null;
    if (!slot) throw bad("اختر مكان الإعلان");
    const days = int(b.days, { min: 1, max: 60, name: "عدد الأيام" });
    const s = await settings(c.env);
    const price = days * Number(slot === "banner" ? s.promo_banner_day : s.promo_search_day);
    const pid = id("pr");
    await batch(c.env, [
      stmt(c.env, "INSERT INTO promotions (id, item_id, publisher_id, slot, days, price, payment_ref, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", pid, it.id, u.id, slot, days, price, str(b.paymentRef, { max: 40 }) || null, now()),
      audit(c.env, u.id, "promo.requested", `promo:${pid}`, { slot, days, price }, c.ip),
    ]);
    await notifyStaff(c.env, c, "payment.new", `طلب إعلان مموّل: «${it.title}»`, `${slot === "banner" ? "شريط الرئيسية" : "أعلى نتائج البحث"} • ${days} يوماً • ${price.toLocaleString("ar")} ج.س`, "/promotions");
    return json({ ok: true, price });
  });
  r.on("GET", "/go/p/:id", async (c) => {
    const p = await one(c.env, "SELECT p.id, i.type, i.slug FROM promotions p JOIN items i ON i.id = p.item_id WHERE p.id = ?", c.params.id);
    if (!p) throw notFound();
    c.waitUntil(run(c.env, "UPDATE promotions SET clicks = clicks + 1 WHERE id = ?", p.id));
    return redirect(`/${p.type}/${p.slug}`);
  });

  // ---------------------------------------------------------------- Android store app: updates
  // The app sends the packages installed on the phone; we answer with the newer
  // approved versions and the fingerprints the phone must check before installing.
  const updates = async (c) => {
    if (!(await limit(c.env, `upd:${c.ip}`, 120, 3600e3))) throw new HttpError(429, "طلبات كثيرة");
    const b = await body(c.request, 200_000);
    const apps = (Array.isArray(b.apps) ? b.apps : []).slice(0, 400).filter((a) => a && typeof a.package === "string" && /^[\w.]{3,200}$/.test(a.package));
    if (!apps.length) return json({ ok: true, updates: [], known: [], mismatched: [], apps: [] });
    const rows = await all(c.env, `SELECT i.id, i.slug, i.type, i.title, i.icon_key, i.price, i.package_name, i.cert_sha256, v.version_code, v.version_name, v.size, v.sha256, v.release_notes, v.published_at
      FROM items i JOIN versions v ON v.id = i.current_version_id WHERE i.status = 'published' AND i.package_name IN (${apps.map(() => "?").join(",")})`, ...apps.map((a) => a.package));
    const known = rows.map((x) => x.package_name);
    const updates = rows.filter((x) => { const a = apps.find((y) => y.package === x.package_name); return a && Number(a.versionCode) < x.version_code && (!a.cert || !x.cert_sha256 || a.cert.toUpperCase() === x.cert_sha256); })
      .map((x) => ({ itemId: x.id, package: x.package_name, title: x.title, icon: mediaUrl(x.icon_key), versionCode: x.version_code, versionName: x.version_name, size: x.size, sha256: x.sha256, cert: x.cert_sha256, notes: x.release_notes, url: `/${x.type}/${x.slug}`, paid: x.price > 0, publishedAt: x.published_at }));
    // Installed apps signed by someone else than the approved publisher are flagged.
    const mismatched = rows.filter((x) => { const a = apps.find((y) => y.package === x.package_name); return a && a.cert && x.cert_sha256 && a.cert.toUpperCase() !== x.cert_sha256; }).map((x) => x.package_name);
    const appsOut = rows.map((x) => ({ package: x.package_name, itemId: x.id, title: x.title, icon: mediaUrl(x.icon_key), url: `/${x.type}/${x.slug}`, versionName: x.version_name, versionCode: x.version_code }));
    return json({ ok: true, updates, known, mismatched, apps: appsOut });
  };
  r.on("POST", "/api/updates", updates);
  // The catalogue's package names: the phone keeps its installed list to itself and only
  // asks about apps that exist here.
  r.on("GET", "/api/v1/packages", async (c) => {
    const rows = await all(c.env, "SELECT package_name, status FROM items WHERE status IN ('published','suspended','removed') AND package_name IS NOT NULL AND listing IS NULL");
    return json({ ok: true, packages: rows.filter((x) => x.status === "published").map((x) => x.package_name), watch: rows.filter((x) => x.status !== "published").map((x) => x.package_name) }, 200, { "cache-control": "public, max-age=900" });
  });
  r.on("POST", "/api/v1/updates", updates);

  // ---------------------------------------------------------------- licences for paid apps
  r.on("GET", "/api/me/license/:item", async (c) => {
    const u = await requireUser(c);
    const it = await one(c.env, "SELECT id, package_name FROM items WHERE id = ? OR package_name = ?", c.params.item, c.params.item);
    if (!it || !it.package_name) throw notFound();
    const ent = await one(c.env, "SELECT 1 FROM entitlements WHERE user_id = ? AND item_id = ? AND revoked_at IS NULL", u.id, it.id);
    if (!ent) throw new HttpError(402, "لم تشترِ هذا التطبيق");
    const user = (await sha(`${u.id}:${it.package_name}`)).slice(0, 32); // per-app pseudonymous id: no personal data for the publisher
    const token = await signLicense(c.env, { pkg: it.package_name, sub: user, iat: Math.floor(now() / 1000), exp: Math.floor((now() + 7 * DAY) / 1000) });
    return json({ ok: true, token });
  });
  r.on("POST", "/api/v1/license/verify", async (c) => {
    const b = await body(c.request);
    const t = await verifyLicense(c.env, String(b.token || ""));
    if (!t) return json({ ok: true, valid: false });
    // Tokens live 7 days: after a refund the app stops getting new ones.
    const it = await one(c.env, "SELECT id FROM items WHERE package_name = ?", t.pkg);
    return json({ ok: true, valid: !!it && t.exp * 1000 > now() && (!b.package || b.package === t.pkg), package: t.pkg, user: t.sub, expires: t.exp });
  });
  r.on("GET", "/.well-known/albushra-license-key.json", async (c) => json({ ok: true, alg: "ES256", key: await licensePublicJwk(c.env) }, 200, { "cache-control": "public, max-age=3600" }));
}

// Admin side (registered on the admin host).
export function engageAdminRoutes(r) {
  r.on("GET", "/api/admin/collections", async (c) => {
    await requireStaff(c, "content");
    const cols = await all(c.env, "SELECT * FROM collections ORDER BY sort, created_at");
    const items = await all(c.env, "SELECT ci.collection_id, ci.item_id, ci.sort, i.title FROM collection_items ci JOIN items i ON i.id = ci.item_id ORDER BY ci.sort");
    const published = await all(c.env, "SELECT id, title, type FROM items WHERE status IN ('published','coming_soon') ORDER BY title");
    return json({ ok: true, collections: cols.map((x) => ({ ...x, items: items.filter((y) => y.collection_id === x.id) })), published });
  });
  r.on("POST", "/api/admin/collections", async (c) => {
    const u = await requireStaff(c, "content");
    const b = await body(c.request);
    const title = str(b.title, { min: 3, max: 80, name: "العنوان" });
    const slug = str(b.slug, { min: 3, max: 40, name: "الرابط", pattern: /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/ });
    const cid = b.id ? String(b.id) : id("c");
    const ids = [...new Set((Array.isArray(b.items) ? b.items : []).map(String))].slice(0, 30);
    await batch(c.env, [
      stmt(c.env, `INSERT INTO collections (id, slug, title, subtitle, status, sort, on_home, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, subtitle = excluded.subtitle, status = excluded.status, sort = excluded.sort, on_home = excluded.on_home, updated_at = excluded.updated_at`,
        cid, slug, title, str(b.subtitle, { max: 160 }), b.status === "published" ? "published" : "draft", int(b.sort ?? 0, { min: 0, max: 999 }), b.onHome ? 1 : 0, u.id, now(), now()),
      stmt(c.env, "DELETE FROM collection_items WHERE collection_id = ?", cid),
      ...ids.map((x, i) => stmt(c.env, "INSERT INTO collection_items (collection_id, item_id, sort) VALUES (?, ?, ?)", cid, x, i)),
      audit(c.env, u.id, "collection.saved", `collection:${cid}`, { title, items: ids.length }, c.ip),
    ]);
    return json({ ok: true, id: cid });
  });
  r.on("POST", "/api/admin/collections/:id/delete", async (c) => {
    const u = await requireStaff(c, "content");
    await batch(c.env, [stmt(c.env, "DELETE FROM collection_items WHERE collection_id = ?", c.params.id), stmt(c.env, "DELETE FROM collections WHERE id = ?", c.params.id), audit(c.env, u.id, "collection.deleted", `collection:${c.params.id}`, {}, c.ip)]);
    return json({ ok: true });
  });

  r.on("GET", "/api/admin/prereg", async (c) => {
    await requireStaff(c, "content");
    const rows = await all(c.env, `SELECT i.id, i.type, i.status, i.prereg_status, i.prereg_count, p.store_name, (SELECT meta_json FROM versions v WHERE v.item_id = i.id ORDER BY seq DESC LIMIT 1) AS meta
      FROM items i JOIN publishers p ON p.user_id = i.publisher_id WHERE i.prereg_status IS NOT NULL ORDER BY (i.prereg_status = 'requested') DESC, i.updated_at DESC LIMIT 100`);
    return json({ ok: true, items: rows.map((x) => { const m = parse(x.meta); return { ...x, meta: undefined, title: m.title, summary: m.summary, description: m.description, icon: mediaUrl(m.icon), shots: (m.shots || []).map(mediaUrl) }; }) });
  });
  r.on("POST", "/api/admin/prereg/:id/decide", async (c) => {
    const u = await requireStaff(c, "content");
    const b = await body(c.request);
    const it = await one(c.env, "SELECT * FROM items WHERE id = ? AND prereg_status = 'requested'", c.params.id);
    if (!it) throw bad("ليس بانتظار القرار");
    if (it.publisher_id === u.id) throw forbidden("لا تقرر في عملك بنفسك");
    const v = await one(c.env, "SELECT meta_json FROM versions WHERE item_id = ? ORDER BY seq DESC LIMIT 1", it.id);
    const m = parse(v?.meta_json);
    if (b.decision === "approve") {
      const search = normalizeAr([m.title, m.summary, m.description?.slice(0, 1000), it.slug].filter(Boolean).join(" "));
      await batch(c.env, [
        stmt(c.env, "UPDATE items SET status = 'coming_soon', prereg_status = 'approved', title = ?, category = ?, summary = ?, description = ?, icon_key = ?, price = ?, search_text = ?, updated_at = ? WHERE id = ?",
          m.title || it.title, m.category || it.category, m.summary || "", m.description || "", m.icon || null, m.price || 0, search, now(), it.id),
        stmt(c.env, "DELETE FROM media WHERE item_id = ? AND kind = 'shot'", it.id),
        ...(m.shots || []).map((k, n) => stmt(c.env, "INSERT INTO media (id, item_id, kind, key, sort) VALUES (?, ?, 'shot', ?, ?)", id("m"), it.id, k, n)),
        audit(c.env, u.id, "prereg.approved", `item:${it.id}`, {}, c.ip),
      ]);
      await notifyUser(c.env, c, it.publisher_id, "prereg.approved", `صفحة «قريباً» لـ«${m.title || it.title}» منشورة`, "يستطيع الناس التسجيل المسبق الآن، وسنبلغهم فور النشر", "/publisher");
      const fans = await all(c.env, "SELECT user_id FROM follows WHERE publisher_id = ? LIMIT 5000", it.publisher_id);
      for (const f of fans) await notifyUser(c.env, c, f.user_id, "store.coming", `قريباً من متجر تتابعه: «${m.title || it.title}»`, "سجّل مسبقاً ليصلك إشعار يوم النشر", `/${it.type}/${it.slug}`);
    } else {
      const reason = str(b.reason, { min: 5, max: 500, name: "السبب" });
      await batch(c.env, [stmt(c.env, "UPDATE items SET prereg_status = 'rejected' WHERE id = ?", it.id), audit(c.env, u.id, "prereg.rejected", `item:${it.id}`, { reason }, c.ip)]);
      await notifyUser(c.env, c, it.publisher_id, "prereg.rejected", "لم تُعتمد صفحة «قريباً»", reason, "/publisher");
    }
    return json({ ok: true });
  });

  r.on("GET", "/api/admin/promotions", async (c) => {
    await requireStaff(c, "finance");
    const rows = await all(c.env, "SELECT p.*, i.title, i.slug, i.type, s.store_name FROM promotions p JOIN items i ON i.id = p.item_id JOIN publishers s ON s.user_id = p.publisher_id ORDER BY (p.status = 'requested') DESC, p.created_at DESC LIMIT 100");
    const st = await settings(c.env);
    return json({ ok: true, items: rows, prices: { banner: Number(st.promo_banner_day), search: Number(st.promo_search_day) } });
  });
  r.on("POST", "/api/admin/promotions/:id/decide", async (c) => {
    const u = await requireStaff(c, "finance");
    const b = await body(c.request);
    const p = await one(c.env, "SELECT p.*, i.title FROM promotions p JOIN items i ON i.id = p.item_id WHERE p.id = ?", c.params.id);
    if (!p) throw notFound();
    if (p.publisher_id === u.id) throw forbidden("لا تعتمد إعلانك بنفسك");
    if (b.decision === "approve") {
      if (p.status !== "requested") throw bad("الطلب ليس جديداً");
      const start = b.start ? Date.parse(b.start) : now();
      if (!Number.isFinite(start)) throw bad("تاريخ البدء غير صالح");
      await batch(c.env, [stmt(c.env, "UPDATE promotions SET status = 'approved', starts_at = ?, ends_at = ?, decided_by = ?, payment_ref = COALESCE(?, payment_ref) WHERE id = ?", start, start + p.days * DAY, u.id, str(b.paymentRef, { max: 40 }) || null, p.id), audit(c.env, u.id, "promo.approved", `promo:${p.id}`, { start }, c.ip)]);
      await notifyUser(c.env, c, p.publisher_id, "promo.approved", `اعتُمد إعلان «${p.title}»`, `يبدأ ${new Date(start).toLocaleDateString("ar-EG")} لمدة ${p.days} يوماً`, "/publisher#/promote");
    } else if (b.decision === "reject" || b.decision === "end") {
      const reason = str(b.reason, { min: 5, max: 500, name: "السبب" });
      await batch(c.env, [stmt(c.env, "UPDATE promotions SET status = ?, reason = ?, decided_by = ?, ends_at = CASE WHEN ? = 'end' THEN ? ELSE ends_at END WHERE id = ?", b.decision === "end" ? "ended" : "rejected", reason, u.id, b.decision, now(), p.id), audit(c.env, u.id, `promo.${b.decision}`, `promo:${p.id}`, { reason }, c.ip)]);
      await notifyUser(c.env, c, p.publisher_id, "promo.rejected", b.decision === "end" ? `أُنهي إعلان «${p.title}»` : `لم يُعتمد إعلان «${p.title}»`, reason, "/publisher#/promote");
    } else throw bad("قرار غير معروف");
    return json({ ok: true });
  });
}

// ---------------------------------------------------------------- helpers used elsewhere
// Fuzzy search over the published catalogue: typo- and hamza-tolerant, also by package name.
export async function searchItems(env, q, limitN = 60, type = null) {
  const words = normalizeAr(q).split(" ").filter(Boolean).slice(0, 5);
  if (!words.length) return [];
  const rows = await all(env, `${CARD_SQL.replace("SELECT i.id,", "SELECT i.search_text, i.package_name, i.id,")} WHERE i.status IN ('published','coming_soon') ${type ? "AND i.type = ?" : ""} LIMIT 2000`, ...(type ? [type] : []));
  const scored = [];
  for (const r of rows) {
    const hay = `${normalizeAr(r.title)} ${r.search_text || ""} ${(r.package_name || "").toLowerCase()}`;
    const tokens = hay.split(/[\s.]+/).filter((t) => t.length > 1);
    let score = 0;
    for (const w of words) {
      if (hay.includes(w)) { score += normalizeAr(r.title).includes(w) ? 4 : 2; continue; }
      let best = 0;
      for (const t of tokens) { const s = similar(w, t.slice(0, w.length + 2)); if (s > best) best = s; }
      if (best >= 0.72) score += best; else { score = -1; break; }
    }
    if (score > 0) scored.push([score + Math.log10(1 + (r.downloads || 0)) * 0.3, r]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limitN).map(([, r]) => card(r));
}
function similar(a, b) {
  if (a === b) return 1;
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  const d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
}

export async function priceTarget(env, b) {
  if (b.bundleId) {
    const bd = await one(env, "SELECT * FROM bundles WHERE id = ? AND status = 'active'", String(b.bundleId));
    if (!bd) throw notFound("الحزمة غير متاحة");
    const items = await all(env, "SELECT i.id, i.publisher_id, i.price FROM bundle_items x JOIN items i ON i.id = x.item_id WHERE x.bundle_id = ? AND i.status = 'published'", bd.id);
    return { kind: "bundle", bundle: bd, items, price: bd.price, publisher_id: bd.publisher_id, itemId: items[0]?.id };
  }
  const it = await one(env, "SELECT * FROM items WHERE id = ? AND status = 'published'", String(b.itemId || ""));
  if (!it) throw notFound("العمل غير متاح");
  return { kind: "item", item: it, items: [it], price: it.price, publisher_id: it.publisher_id, itemId: it.id };
}
export async function applyCoupon(env, userId, target, codeIn) {
  if (!codeIn) return { price: target.price, discount: 0, code: null };
  const code = String(codeIn).trim().toUpperCase();
  const c = await one(env, "SELECT * FROM coupons WHERE code = ?", code);
  if (!c || !c.active || (c.expires_at && c.expires_at < now()) || c.used >= c.max_uses) throw bad("كود الخصم غير صالح أو منتهٍ");
  if (c.publisher_id !== target.publisher_id || (c.item_id && (target.kind !== "item" || c.item_id !== target.itemId))) throw bad("الكود لا ينطبق على هذا العمل");
  if (await one(env, "SELECT 1 FROM coupon_uses WHERE code = ? AND user_id = ?", code, userId)) throw bad("استخدمت هذا الكود من قبل");
  const discount = c.kind === "free" ? target.price : c.kind === "percent" ? Math.round((target.price * c.value) / 100) : Math.min(c.value, target.price);
  return { price: Math.max(0, target.price - discount), discount, code, label: c.kind === "free" ? "مجاناً" : c.kind === "percent" ? `خصم ${c.value}٪` : `خصم ${c.value} ج.س` };
}

// Entitlement statements for an order (every item of a bundle).
export function grantStmts(env, o, itemIds) {
  return itemIds.map((iid) => env.DB.prepare("INSERT INTO entitlements (user_id, item_id, order_id, granted_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, item_id) DO UPDATE SET order_id = excluded.order_id, granted_at = excluded.granted_at, revoked_at = NULL WHERE entitlements.revoked_at IS NOT NULL").bind(o.user_id, iid, o.id, now()));
}

// Live sponsored placement for a slot (respects dates); counts an impression.
export async function liveSponsored(env, ctx, slot, max = 1) {
  const rows = await all(env, `${CARD_SQL.replace("SELECT i.id,", "SELECT pm.id AS promo_id, i.id,")} JOIN promotions pm ON pm.item_id = i.id
    WHERE pm.slot = ? AND pm.status = 'approved' AND pm.starts_at <= ? AND pm.ends_at > ? AND i.status = 'published' ORDER BY RANDOM() LIMIT ?`, slot, now(), now(), max);
  if (rows.length && ctx?.waitUntil) ctx.waitUntil(env.DB.batch(rows.map((r) => env.DB.prepare("UPDATE promotions SET impressions = impressions + 1 WHERE id = ?").bind(r.promo_id))));
  const out = [];
  for (const r of rows) {
    const shot = await one(env, "SELECT key FROM media WHERE item_id = ? AND kind = 'shot' ORDER BY sort LIMIT 1", r.id);
    out.push({ ...card(r), promoId: r.promo_id, sponsored: true, shot: shot ? mediaUrl(shot.key) : null, summary: r.summary, url: `/go/p/${r.promo_id}` });
  }
  return out;
}

// After an approval: tell followers (new work), wishlisters (price drop) and pre-registered users (launch).
export async function afterPublish(env, ctx, item, meta, wasPublished) {
  const url = `/${item.type}/${item.slug}`, title = meta.title || item.title;
  if (!wasPublished) {
    const fans = await all(env, "SELECT user_id FROM follows WHERE publisher_id = ? LIMIT 5000", item.publisher_id);
    for (const f of fans) await notifyUser(env, ctx, f.user_id, "store.new", `جديد من متجر تتابعه: «${title}»`, meta.summary || "منشور الآن ومفحوص", url);
    const pre = await all(env, "SELECT user_id FROM preregs WHERE item_id = ? AND notified_at IS NULL LIMIT 10000", item.id);
    for (const p of pre) await notifyUser(env, ctx, p.user_id, "prereg.launch", `🎉 «${title}» متاح الآن`, "سجّلت مسبقاً — نزّله الآن", url);
    if (pre.length) await run(env, "UPDATE preregs SET notified_at = ? WHERE item_id = ?", now(), item.id);
  }
  const newPrice = meta.price || 0;
  const drops = await all(env, "SELECT user_id, price_seen FROM wishlist WHERE item_id = ? AND price_seen > ? LIMIT 5000", item.id, newPrice);
  for (const w of drops) await notifyUser(env, ctx, w.user_id, "wish.price", `انخفض سعر «${title}» في قائمة أمنياتك`, newPrice ? `من ${w.price_seen} إلى ${newPrice} ج.س` : "صار مجانياً", url);
  if (drops.length) await run(env, "UPDATE wishlist SET price_seen = ? WHERE item_id = ?", newPrice, item.id);
}

// ---------------------------------------------------------------- licence keys (ES256, generated once)
let licKey = null;
async function licenseKeys(env) {
  if (licKey) return licKey;
  let row = await one(env, "SELECT value FROM settings WHERE key = 'license_jwk'");
  if (!row) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    await run(env, "INSERT OR IGNORE INTO settings (key, value) VALUES ('license_jwk', ?)", JSON.stringify(await crypto.subtle.exportKey("jwk", kp.privateKey)));
    row = await one(env, "SELECT value FROM settings WHERE key = 'license_jwk'");
  }
  const jwk = JSON.parse(row.value);
  const pub = { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y };
  licKey = { priv: await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]), pub: await crypto.subtle.importKey("jwk", pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]), pubJwk: pub };
  return licKey;
}
async function licensePublicJwk(env) { return (await licenseKeys(env)).pubJwk; }
async function signLicense(env, payload) {
  const k = await licenseKeys(env);
  const h = b64url(te(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "albushra-license-1" }))), p = b64url(te(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k.priv, te(`${h}.${p}`)));
  return `${h}.${p}.${b64url(sig)}`;
}
async function verifyLicense(env, token) {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return null;
  try {
    const k = await licenseKeys(env);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k.pub, unb64url(s), te(`${h}.${p}`));
    return ok ? JSON.parse(new TextDecoder().decode(unb64url(p))) : null;
  } catch { return null; }
}
async function sha(s) {
  const d = await crypto.subtle.digest("SHA-256", te(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
