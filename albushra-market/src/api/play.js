// Google Play pages for Al-Bushra's own apps (house store only): a listing with name,
// description, icon and screenshots, plus the closed-testing group and Play links.
// No file is hosted or scanned here, so these pages never show a download button or a
// trust card; installation happens on Google Play.
import { one, all, now, settings, batch, stmt, audit, parse, normalizeAr } from "../lib/db.js";
import { json, body, str, bad, forbidden, notFound } from "../lib/http.js";
import { requireUser } from "../lib/auth.js";
import { id } from "../lib/crypto.js";
import { ownKey } from "../lib/files.js";
import { notifyStaff } from "../lib/notify.js";

export const PKG = /^[a-zA-Z][\w]*(\.[a-zA-Z_][\w]*)+$/;
export function playLinks(pkg, ext) {
  if (!ext || !pkg) return null;
  return { group: ext.group || null, testing: ext.mode === "store" ? null : `https://play.google.com/apps/testing/${pkg}`, store: `https://play.google.com/store/apps/details?id=${pkg}`, mode: ext.mode === "store" ? "store" : "testing" };
}
export async function isHouse(env, userId) {
  const s = await settings(env);
  const p = await one(env, "SELECT slug, status FROM publishers WHERE user_id = ?", userId);
  return !!p && p.status === "verified" && p.slug === (s.house_store || "albushra");
}

export function playRoutes(r) {
  // Upsert by package. An app already published here with an APK only gains the Play links.
  r.on("POST", "/api/publisher/external", async (c) => {
    const u = await requireUser(c);
    if (!(await isHouse(c.env, u.id))) throw forbidden("صفحات روابط Google Play خاصة بمتجر البشرى للتكنولوجيا");
    const b = await body(c.request);
    const pkg = str(b.package, { min: 3, max: 150, name: "اسم الحزمة" });
    if (!PKG.test(pkg)) throw bad("اسم الحزمة غير صالح");
    const mode = b.mode === "store" ? "store" : "testing";
    const group = b.group ? str(b.group, { max: 200, name: "رابط القروب" }) : null;
    if (group && !/^https:\/\/groups\.google\.com\/g\/[\w.-]{2,80}\/?$/.test(group)) throw bad("رابط القروب يجب أن يكون من groups.google.com");
    const ext = { mode, group };
    const t = now();
    const cur = await one(c.env, "SELECT * FROM items WHERE package_name = ?", pkg);
    if (cur && cur.publisher_id !== u.id) throw forbidden("اسم الحزمة مسجّل لمتجر آخر");
    if (cur && cur.listing !== "external") {
      await batch(c.env, [stmt(c.env, "UPDATE items SET ext_json = ?, updated_at = ? WHERE id = ?", JSON.stringify(ext), t, cur.id), audit(c.env, u.id, "item.play_links", `item:${cur.id}`, ext, c.ip)]);
      return json({ ok: true, id: cur.id, slug: cur.slug, kind: "links_added" });
    }
    const type = b.type === "game" ? "game" : "app";
    const cat = await one(c.env, "SELECT slug FROM categories WHERE slug = ? AND type = ?", String(b.category || ""), type);
    if (!cat) throw bad("الفئة غير صالحة لهذا النوع");
    const title = str(b.title, { min: 2, max: 120, name: "الاسم" });
    const summary = str(b.summary, { max: 160, name: "الوصف المختصر" });
    const description = str(b.description, { min: 10, max: 10000, name: "الوصف الكامل" });
    const age = ["4+", "9+", "13+", "18+"].includes(b.age) ? b.age : "4+";
    const icon = b.icon ? ownKey(b.icon, u.id, "media") : cur?.icon_key || null;
    const shots = Array.isArray(b.shots) ? b.shots.slice(0, 8).map((k) => ownKey(k, u.id, "media")) : null;
    const search = normalizeAr([title, summary, description.slice(0, 2000), pkg].join(" "));
    const iid = cur ? cur.id : id("i");
    const slug = cur ? cur.slug : str(b.slug || "", { max: 40 }).toLowerCase().replace(/[^a-z0-9-]/g, "") || `play-${iid.slice(-6)}`;
    if (!cur && (await one(c.env, "SELECT 1 FROM items WHERE slug = ?", slug))) throw bad("الرابط مستخدم، اختر غيره");
    const ops = [cur
      ? stmt(c.env, "UPDATE items SET type = ?, title = ?, category = ?, summary = ?, description = ?, age_rating = ?, icon_key = ?, search_text = ?, ext_json = ?, status = CASE WHEN status = 'removed' THEN status ELSE 'published' END, updated_at = ? WHERE id = ?",
        type, title, cat.slug, summary, description, age, icon, search, JSON.stringify(ext), t, iid)
      : stmt(c.env, `INSERT INTO items (id, publisher_id, type, slug, title, category, summary, description, price, age_rating, icon_key, status, package_name, search_text, published_at, created_at, updated_at, listing, ext_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'published', ?, ?, ?, ?, ?, 'external', ?)`, iid, u.id, type, slug, title, cat.slug, summary, description, age, icon, pkg, search, t, t, t, JSON.stringify(ext))];
    if (shots) ops.push(stmt(c.env, "DELETE FROM media WHERE item_id = ? AND kind = 'shot'", iid), ...shots.map((k, n) => stmt(c.env, "INSERT INTO media (id, item_id, kind, key, sort) VALUES (?, ?, 'shot', ?, ?)", id("m"), iid, k, n)));
    ops.push(audit(c.env, u.id, cur ? "item.play_updated" : "item.play_listed", `item:${iid}`, { pkg, mode, group: !!group }, c.ip));
    await batch(c.env, ops);
    if (!cur) await notifyStaff(c.env, c, "system", `صفحة Google Play جديدة: «${title}»`, "بلا ملف — التثبيت من Google Play", `/items?q=${encodeURIComponent(pkg)}`);
    return json({ ok: true, id: iid, slug, kind: cur ? "updated" : "created" });
  });
}
