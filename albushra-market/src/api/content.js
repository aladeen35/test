// Kids mode (parental PIN, age filter), personal lists, and page analytics for publishers.
import { one, all, run, now, limit, batch, stmt, audit, settings } from "../lib/db.js";
import { json, html, body, str, bad, notFound, HttpError, forbidden, esc } from "../lib/http.js";
import { requireUser } from "../lib/auth.js";
import { id, hashPassword, verifyPassword } from "../lib/crypto.js";
import { CARD_SQL, card } from "../lib/catalog.js";

export const AGES = ["4+", "9+", "13+", "18+"];
export const ageRank = (a) => Math.max(0, AGES.indexOf(a || "4+"));
export const ageOk = (itemAge, max) => !max || ageRank(itemAge) <= ageRank(max);
/** SQL fragment for the kids filter (items alias i). */
export const ageSql = (max) => (max ? ` AND (CASE i.age_rating WHEN '4+' THEN 0 WHEN '9+' THEN 1 WHEN '13+' THEN 2 ELSE 3 END) <= ${ageRank(max)}` : "");

export async function checkParentPin(env, u, pin) {
  if (!u.kids_age) return;
  if (!pin) throw new HttpError(403, "وضع الأطفال مفعّل: اطلب من ولي الأمر إدخال رمز الوالدين", { parentPin: true });
  if (!(await limit(env, `kidspin:${u.id}`, 8, 3600e3))) throw new HttpError(429, "محاولات كثيرة، حاول بعد ساعة");
  if (!(await verifyPassword(String(pin), u.kids_pin || ""))) throw new HttpError(403, "رمز الوالدين غير صحيح", { parentPin: true });
}

export async function trackView(env, itemId, country) {
  const d = new Date().toISOString();
  await batch(env, [
    stmt(env, "INSERT INTO item_stats (item_id, day, views) VALUES (?, ?, 1) ON CONFLICT(item_id, day) DO UPDATE SET views = views + 1", itemId, d.slice(0, 10)),
    stmt(env, "INSERT INTO item_geo (item_id, month, country, views) VALUES (?, ?, ?, 1) ON CONFLICT(item_id, month, country) DO UPDATE SET views = views + 1", itemId, d.slice(0, 7), /^[A-Z]{2}$/.test(country || "") ? country : "XX"),
  ]);
}

export function contentRoutes(r) {
  // ---------------------------------------------------------------- kids mode
  r.on("GET", "/api/me/kids", async (c) => {
    const u = await requireUser(c);
    return json({ ok: true, on: !!u.kids_age, age: u.kids_age || null });
  });
  r.on("POST", "/api/me/kids", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    if (u.kids_age) await checkParentPin(c.env, u, b.pin);
    if (b.on) {
      const age = AGES.slice(0, 3).includes(b.age) ? b.age : "4+";
      let hash = u.kids_pin;
      if (!u.kids_age || b.newPin) {
        const pin = String(b.newPin || b.pin || "");
        if (!/^\d{4,6}$/.test(pin)) throw bad("رمز الوالدين: من 4 إلى 6 أرقام");
        hash = await hashPassword(pin);
      }
      await batch(c.env, [stmt(c.env, "UPDATE users SET kids_age = ?, kids_pin = ? WHERE id = ?", age, hash, u.id), audit(c.env, u.id, "kids.on", `user:${u.id}`, { age }, c.ip)]);
      return json({ ok: true, on: true, age });
    }
    await batch(c.env, [stmt(c.env, "UPDATE users SET kids_age = NULL WHERE id = ?", u.id), audit(c.env, u.id, "kids.off", `user:${u.id}`, {}, c.ip)]);
    return json({ ok: true, on: false });
  });

  // ---------------------------------------------------------------- personal lists
  r.on("GET", "/api/me/lists", async (c) => {
    const u = await requireUser(c);
    const item = c.url.searchParams.get("item");
    const rows = await all(c.env, `SELECT l.*, (SELECT COUNT(*) FROM list_items x WHERE x.list_id = l.id) AS n${item ? ", EXISTS(SELECT 1 FROM list_items y WHERE y.list_id = l.id AND y.item_id = ?) AS has" : ""} FROM lists l WHERE l.user_id = ? ORDER BY l.updated_at DESC`, ...(item ? [item] : []), u.id);
    return json({ ok: true, lists: rows.map((l) => ({ id: l.id, title: l.title, description: l.description, public: !!l.public, n: l.n, has: !!l.has, url: `/list/${l.id}` })) });
  });
  r.on("POST", "/api/lists", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    if ((await one(c.env, "SELECT COUNT(*) AS n FROM lists WHERE user_id = ?", u.id)).n >= 30) throw bad("الحد 30 قائمة");
    if (/https?:\/\/|www\./i.test(`${b.title} ${b.description}`)) throw bad("الروابط غير مسموحة في القوائم");
    const lid = id("ls");
    await run(c.env, "INSERT INTO lists (id, user_id, title, description, public, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)", lid, u.id, str(b.title, { min: 2, max: 60, name: "اسم القائمة" }), str(b.description, { max: 300 }), b.public === false ? 0 : 1, now(), now());
    if (b.itemId) await run(c.env, "INSERT OR IGNORE INTO list_items (list_id, item_id, created_at) SELECT ?, id, ? FROM items WHERE id = ? AND status = 'published'", lid, now(), String(b.itemId));
    return json({ ok: true, id: lid, url: `/list/${lid}` });
  });
  r.on("POST", "/api/lists/:id", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const l = await one(c.env, "SELECT * FROM lists WHERE id = ? AND user_id = ?", c.params.id, u.id);
    if (!l) throw notFound();
    if (/https?:\/\/|www\./i.test(`${b.title || ""} ${b.description || ""}`)) throw bad("الروابط غير مسموحة في القوائم");
    await run(c.env, "UPDATE lists SET title = ?, description = ?, public = ?, updated_at = ? WHERE id = ?", b.title !== undefined ? str(b.title, { min: 2, max: 60, name: "اسم القائمة" }) : l.title, b.description !== undefined ? str(b.description, { max: 300 }) : l.description, b.public === undefined ? l.public : b.public ? 1 : 0, now(), l.id);
    return json({ ok: true });
  });
  r.on("POST", "/api/lists/:id/delete", async (c) => {
    const u = await requireUser(c);
    const l = await one(c.env, "SELECT id FROM lists WHERE id = ? AND user_id = ?", c.params.id, u.id);
    if (!l) throw notFound();
    await batch(c.env, [stmt(c.env, "DELETE FROM list_items WHERE list_id = ?", l.id), stmt(c.env, "DELETE FROM lists WHERE id = ?", l.id)]);
    return json({ ok: true });
  });
  r.on("POST", "/api/lists/:id/items", async (c) => {
    const u = await requireUser(c);
    const b = await body(c.request);
    const l = await one(c.env, "SELECT id FROM lists WHERE id = ? AND user_id = ?", c.params.id, u.id);
    if (!l) throw notFound();
    if (b.on) {
      if ((await one(c.env, "SELECT COUNT(*) AS n FROM list_items WHERE list_id = ?", l.id)).n >= 100) throw bad("الحد 100 عمل في القائمة");
      await run(c.env, "INSERT OR IGNORE INTO list_items (list_id, item_id, created_at) SELECT ?, id, ? FROM items WHERE id = ? AND status IN ('published','coming_soon')", l.id, now(), String(b.itemId || ""));
    } else await run(c.env, "DELETE FROM list_items WHERE list_id = ? AND item_id = ?", l.id, String(b.itemId || ""));
    await run(c.env, "UPDATE lists SET updated_at = ? WHERE id = ?", now(), l.id);
    return json({ ok: true, on: !!b.on });
  });

  // ---------------------------------------------------------------- publisher analytics
  r.on("GET", "/api/publisher/stats", async (c) => {
    const u = await requireUser(c);
    const days = [7, 30, 90].includes(Number(c.url.searchParams.get("days"))) ? Number(c.url.searchParams.get("days")) : 30;
    const since = Date.now() - days * 86400e3, sinceDay = new Date(since).toISOString().slice(0, 10);
    const items = await all(c.env, "SELECT id, title, type, slug, price, downloads FROM items WHERE publisher_id = ? AND status IN ('published','coming_soon','suspended')", u.id);
    if (!items.length) return json({ ok: true, days, items: [], series: [], countries: [], totals: {} });
    const ids = items.map((x) => x.id), q = ids.map(() => "?").join(",");
    const views = await all(c.env, `SELECT item_id, day, views FROM item_stats WHERE item_id IN (${q}) AND day >= ?`, ...ids, sinceDay);
    const dls = await all(c.env, `SELECT item_id, day, COUNT(*) AS n FROM downloads WHERE item_id IN (${q}) AND day >= ? GROUP BY item_id, day`, ...ids, sinceDay);
    const sales = await all(c.env, `SELECT item_id, COUNT(*) AS n, COALESCE(SUM(amount - commission),0) AS net, substr(datetime(paid_at/1000,'unixepoch'),1,10) AS day FROM orders WHERE publisher_id = ? AND status = 'paid' AND paid_at >= ? GROUP BY item_id, day`, u.id, since);
    const wish = await all(c.env, `SELECT item_id, COUNT(*) AS n FROM wishlist WHERE item_id IN (${q}) GROUP BY item_id`, ...ids);
    const geo = await all(c.env, `SELECT country, SUM(views) AS n FROM item_geo WHERE item_id IN (${q}) AND month >= ? GROUP BY country ORDER BY n DESC LIMIT 8`, ...ids, sinceDay.slice(0, 7));
    const followers = (await one(c.env, "SELECT COUNT(*) AS n FROM follows WHERE publisher_id = ?", u.id)).n;
    const sum = (arr, f, k = "n") => arr.filter(f).reduce((a, x) => a + (x[k] || 0), 0);
    const per = items.map((it) => {
      const v = sum(views, (x) => x.item_id === it.id, "views"), d = sum(dls, (x) => x.item_id === it.id), s = sum(sales, (x) => x.item_id === it.id);
      return { id: it.id, title: it.title, type: it.type, url: `/${it.type}/${it.slug}`, views: v, downloads: d, sales: s, net: sum(sales, (x) => x.item_id === it.id, "net"), wish: sum(wish, (x) => x.item_id === it.id), conversion: v ? Math.min(100, Math.round(((it.price ? s : d) / v) * 1000) / 10) : null };
    }).sort((a, b) => b.views - a.views);
    const series = [];
    for (let t = since; t <= Date.now(); t += 86400e3) {
      const day = new Date(t).toISOString().slice(0, 10);
      series.push({ day, views: sum(views, (x) => x.day === day, "views"), downloads: sum(dls, (x) => x.day === day), sales: sum(sales, (x) => x.day === day) });
    }
    const coupons = await all(c.env, "SELECT code, kind, value, used, max_uses FROM coupons WHERE publisher_id = ? ORDER BY used DESC LIMIT 5", u.id);
    const promos = await all(c.env, "SELECT p.slot, p.impressions, p.clicks, i.title FROM promotions p JOIN items i ON i.id = p.item_id WHERE p.publisher_id = ? AND p.status IN ('approved','ended') ORDER BY p.created_at DESC LIMIT 5", u.id);
    return json({ ok: true, days, items: per, series, countries: geo, followers, coupons, promos,
      totals: { views: sum(per, () => true, "views"), downloads: sum(per, () => true, "downloads"), sales: sum(per, () => true, "sales"), net: sum(per, () => true, "net") } });
  });
}

export function contentAdminRoutes() {}

// Public page of a personal list.
export async function listPage(c, layout, rankRow) {
  const l = await one(c.env, "SELECT l.*, u.name FROM lists l JOIN users u ON u.id = l.user_id WHERE l.id = ?", c.params.id);
  if (!l || (!l.public && (!c.user || c.user.id !== l.user_id))) throw notFound("القائمة غير موجودة أو خاصة");
  const rows = (await all(c.env, `${CARD_SQL} JOIN list_items x ON x.item_id = i.id WHERE x.list_id = ? AND i.status IN ('published','coming_soon') ORDER BY x.created_at DESC`, l.id)).map(card);
  const mine = c.user && c.user.id === l.user_id;
  const body = `<header class="colh"><span class="blabel">قائمة ${esc(l.name.split(" ")[0])}</span><h1>${esc(l.title)}</h1>${l.description ? `<p class="muted">${esc(l.description)}</p>` : ""}
    <p class="lacts"><button class="btn sm" type="button" data-share data-title="${esc(l.title)}">مشاركة القائمة</button>${mine ? ` <a class="btn sm ghost" href="/account/lists">إدارة قوائمي</a>${l.public ? "" : ' <span class="pill mute">خاصة</span>'}` : ""}</p></header>
    ${rows.length ? `<div class="rlist">${rows.map((x, i) => rankRow(x, i + 1)).join("")}</div>` : '<div class="empty"><p>القائمة فارغة بعد.</p></div>'}`;
  return html(layout(c, { title: l.title, desc: l.description || `قائمة من سوق بشرى: ${l.title}`, body, canonical: `/list/${l.id}`, og: rows[0]?.icon, noindex: !l.public }));
}
