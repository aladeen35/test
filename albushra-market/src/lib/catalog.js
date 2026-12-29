// Public shapes of items and stores (never leaks private fields).
import { all, one, parse } from "./db.js";
import { mediaUrl } from "./files.js";
import { playLinks } from "../api/play.js";

export const TYPE_AR = { app: "تطبيق", game: "لعبة", book: "كتاب" };
export const TYPE_PATH = { app: "app", game: "game", book: "book" };

export const CARD_SQL = `SELECT i.id, i.slug, i.type, i.title, i.summary, i.price, i.category, i.icon_key, i.downloads, i.rating_sum, i.rating_count,
  i.featured, i.pinned, i.published_at, i.status, i.prereg_count, i.publisher_id, i.age_rating AS age, i.format, i.listing, i.ext_json, p.store_name, p.slug AS store_slug, p.verified_at, v.size, v.version_name, v.risk, c.name_ar AS category_ar
  FROM items i JOIN publishers p ON p.user_id = i.publisher_id LEFT JOIN versions v ON v.id = i.current_version_id
  LEFT JOIN categories c ON c.slug = i.category`;

export function card(r) {
  return {
    id: r.id, slug: r.slug, type: r.type, title: r.title, summary: r.summary, price: r.price, category: r.category, category_ar: r.category_ar,
    icon: mediaUrl(r.icon_key), downloads: r.downloads, rating: r.rating_count ? Math.round((r.rating_sum / r.rating_count) * 10) / 10 : null,
    ratings: r.rating_count, size: r.size, version: r.version_name, risk: r.risk, isNew: r.published_at && Date.now() - r.published_at < 14 * 86400e3,
    store: { name: r.store_name, slug: r.store_slug, verified: !!r.verified_at }, url: `/${TYPE_PATH[r.type]}/${r.slug}`, pinned: !!r.pinned,
    soon: r.status === "coming_soon", preregs: r.prereg_count || 0, publisherId: r.publisher_id, age: r.age || "4+", audio: r.format === "audio", external: r.listing === "external", onPlay: !!r.ext_json,
  };
}

export async function listItems(env, { type, category, q, sort = "new", limit = 24, offset = 0, store, featured } = {}) {
  const where = ["i.status = 'published'"];
  const args = [];
  if (type) { where.push("i.type = ?"); args.push(type); }
  if (category) { where.push("i.category = ?"); args.push(category); }
  if (store) { where.push("p.slug = ?"); args.push(store); }
  if (featured) where.push("i.featured = 1");
  if (q) {
    // Fuzzy, typo/hamza tolerant, package names too.
    const { searchItems } = await import("../api/engage.js");
    return (await searchItems(env, q, 60, type || null)).filter((x) => (!category || x.category === category) && (!store || x.store.slug === store)).slice(offset, offset + Math.min(limit, 60));
  }
  const order = { new: "i.pinned DESC, i.published_at DESC", top: "i.downloads DESC", rated: "(i.rating_sum * 1.0 / MAX(i.rating_count, 1)) DESC, i.rating_count DESC", price: "i.price ASC" }[sort] || "i.published_at DESC";
  const rows = await all(env, `${CARD_SQL} WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, Math.min(limit, 60), offset);
  return rows.map(card);
}

export async function itemDetail(env, slug, { viewer } = {}) {
  const r = await one(env, `${CARD_SQL.replace("SELECT i.id,", "SELECT i.description, i.age_rating AS age_rating2, i.disclosures_json, i.book_json, i.video_url, i.current_version_id, i.package_name, i.cert_sha256, i.updated_at, p.bio AS store_bio, p.country, i.id,")} WHERE i.slug = ?`, slug);
  if (!r) return null;
  const visible = r.status === "published" || r.status === "coming_soon" || (viewer && (viewer.id === r.publisher_id || ["content_reviewer", "sysadmin"].includes(viewer.role)));
  if (!visible) return null;
  const v = r.current_version_id ? await one(env, "SELECT * FROM versions WHERE id = ?", r.current_version_id) : null;
  const media = await all(env, "SELECT kind, key FROM media WHERE item_id = ? ORDER BY kind, sort", r.id);
  const scan = v ? parse(v.scan_json) : {};
  const history = await all(env, "SELECT version_name, version_code, published_at, release_notes FROM versions WHERE item_id = ? AND stage IN ('approved','superseded') ORDER BY seq DESC LIMIT 10", r.id);
  const reviews = await all(env, "SELECT r.id, r.rating, r.body, r.created_at, r.reply, r.reply_at, r.helpful, u.name FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.item_id = ? AND r.status = 'visible' ORDER BY r.helpful DESC, r.created_at DESC LIMIT 30", r.id);
  const distRows = await all(env, "SELECT rating, COUNT(*) AS n FROM reviews WHERE item_id = ? AND status = 'visible' GROUP BY rating", r.id);
  const bundles = await all(env, `SELECT b.id, b.slug, b.title, b.price, (SELECT COUNT(*) FROM bundle_items y WHERE y.bundle_id = b.id) AS n,
    (SELECT SUM(i2.price) FROM bundle_items y JOIN items i2 ON i2.id = y.item_id WHERE y.bundle_id = b.id) AS worth
    FROM bundles b JOIN bundle_items x ON x.bundle_id = b.id WHERE x.item_id = ? AND b.status = 'active' LIMIT 4`, r.id);
  const dist = [5, 4, 3, 2, 1].map((s) => ({ stars: s, n: (distRows.find((x) => x.rating === s) || {}).n || 0 }));
  return {
    ...card(r),
    description: r.description, age: r.age, disclosures: parse(r.disclosures_json), book: parse(r.book_json), status: r.status,
    video: r.video_url, shots: media.filter((m) => m.kind === "shot").map((m) => mediaUrl(m.key)),
    store: { ...card(r).store, bio: r.store_bio, country: r.country, verifiedAt: r.verified_at },
    version: v && {
      name: v.version_name, code: v.version_code, size: v.size, sha256: v.sha256, minSdk: v.min_sdk, targetSdk: v.target_sdk,
      publishedAt: v.published_at, notes: v.release_notes, package: v.package_name,
    },
    trust: v && {
      risk: v.risk, scannedAt: v.scanned_at, cert: v.cert_sha256, certSubject: scan.signing?.cert?.subject || null, schemes: scan.signing?.schemes || [],
      permissions: parse(v.permissions_json, []), trackers: scan.trackers || [], av: scan.virustotal || null,
      pdf: scan.kind === "pdf" ? { pages: scan.pages, version: scan.version } : null, audio: scan.kind === "audio" ? { minutes: scan.minutes, bitrate: scan.bitrate } : null, reviewedAt: v.decided_at,
      findings: (scan.findings || []).filter((f) => f.level === "ok" || f.code === "trackers" || f.code === "cleartext"),
    },
    history, reviews, dist, bundles, play: playLinks(r.package_name, parse(r.ext_json, null)), packageName: r.package_name,
  };
}

// Home banners: featured (or most downloaded) works with their first screenshot.
export async function banners(env, limit = 5) {
  const rows = await all(env, `${CARD_SQL} WHERE i.status = 'published' ORDER BY i.featured DESC, i.downloads DESC, i.published_at DESC LIMIT ?`, limit);
  const out = [];
  for (const r of rows) {
    const shot = await one(env, "SELECT key FROM media WHERE item_id = ? AND kind = 'shot' ORDER BY sort LIMIT 1", r.id);
    out.push({ ...card(r), shot: shot ? mediaUrl(shot.key) : null, summary: r.summary });
  }
  return out;
}
