// In-site book reader. Free books and buyers read the whole PDF; everyone else reads a
// sample (the first pages, cut on the server so the rest never leaves it). Paid books
// carry a per-reader watermark drawn into every rendered page.
import { PDFDocument } from "pdf-lib";
import { one, now, limit, settings, parse } from "../lib/db.js";
import { json, notFound, HttpError } from "../lib/http.js";
import { sign, unsign } from "../lib/crypto.js";
import { appSecret } from "../lib/secret.js";
import { isStaff } from "../lib/auth.js";

const SAMPLE_MAX_BYTES = 40 * 1048576; // larger books: no sample (Worker memory)
export const samplePages = (total) => Math.min(15, Math.max(3, Math.ceil((total || 30) * 0.1)));
const maskEmail = (e) => { const [a, d] = String(e || "").split("@"); return d ? `${a.slice(0, 2)}•••@${d}` : ""; };

export function readerRoutes(r) {
  r.on("POST", "/api/items/:id/read", async (c) => {
    const s = await settings(c.env);
    if (s.emergency_downloads_off === "1") throw new HttpError(503, "القراءة والتنزيل متوقفان مؤقتاً لأسباب أمنية");
    const it = await one(c.env, "SELECT i.*, v.file_key, v.size, v.scan_json, v.id AS vid FROM items i JOIN versions v ON v.id = i.current_version_id WHERE i.id = ? AND i.type = 'book'", c.params.id);
    if (!it) throw notFound();
    const u = c.user;
    const staff = u && isStaff(u), owner = u && u.id === it.publisher_id;
    if (it.status !== "published" && !owner && !staff) throw new HttpError(410, "هذا الكتاب غير متاح حالياً");
    if (!(await limit(c.env, `read:${u ? u.id : c.ip}`, 120, 3600e3))) throw new HttpError(429, "طلبات كثيرة، حاول بعد قليل");
    const scan = parse(it.scan_json);
    const audio = scan.kind === "audio";
    const total = scan.pages || null;
    const secret = await appSecret(c.env);
    const link = async (key, name, max) => `/rd/${await sign(secret, { k: key, n: name, exp: now() + (audio ? 6 * 3600e3 : 30 * 60e3), ...(audio ? { a: 1 } : {}), ...(max ? { max } : {}) })}`;

    let full = it.price <= 0 || owner || staff, order = null;
    if (!full && u) {
      const ent = await one(c.env, "SELECT e.order_id, o.number FROM entitlements e LEFT JOIN orders o ON o.id = e.order_id WHERE e.user_id = ? AND e.item_id = ? AND e.revoked_at IS NULL", u.id, it.id);
      if (ent) { full = true; order = ent.number; }
    }
    if (full) {
      const watermark = it.price > 0 ? (owner || staff ? "نسخة مراجعة — سوق بشرى" : [u.name, maskEmail(u.email), order].filter(Boolean).join(" • ")) : null;
      return json({ ok: true, mode: "full", url: await link(it.file_key, it.slug), pages: total, watermark, audio, minutes: scan.minutes || null });
    }
    // Audiobook sample: the first ~10% (at most 5 minutes) of the MP3 stream.
    if (audio) {
      const max = Math.max(64 * 1024, Math.min(Math.ceil(it.size * 0.1), Math.round(((scan.bitrate || 64) * 1000) / 8) * 300));
      return json({ ok: true, mode: "sample", audio: true, url: await link(it.file_key, `${it.slug}-sample`, max), minutes: scan.minutes || null, sampleMinutes: Math.max(1, Math.round((max * 8) / ((scan.bitrate || 64) * 1000) / 60)), price: it.price, login: !u });
    }
    // Sample: cut once per version and keep it in R2.
    const key = `samples/${it.vid}.pdf`;
    let head = await c.env.FILES.head(key);
    if (!head) {
      if (!it.size || it.size > SAMPLE_MAX_BYTES) return json({ ok: true, mode: "none", reason: "لا تتوفر عيّنة لهذا الكتاب" });
      try {
        const obj = await c.env.FILES.get(it.file_key);
        const src = await PDFDocument.load(await obj.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false });
        const n = Math.min(samplePages(src.getPageCount()), src.getPageCount());
        const out = await PDFDocument.create();
        const pages = await out.copyPages(src, [...Array(n).keys()]);
        pages.forEach((p) => out.addPage(p));
        out.setTitle(`${it.title} — عيّنة`);
        out.setProducer("سوق بشرى الرقمي");
        await c.env.FILES.put(key, await out.save(), { httpMetadata: { contentType: "application/pdf" }, customMetadata: { pages: String(n), total: String(src.getPageCount()) } });
        head = await c.env.FILES.head(key);
      } catch (e) {
        console.error("sample", it.id, e && e.message);
        return json({ ok: true, mode: "none", reason: "تعذّر تجهيز عيّنة لهذا الكتاب" });
      }
    }
    return json({ ok: true, mode: "sample", url: await link(key, `${it.slug}-sample`), pages: Number(head.customMetadata?.total) || total, samplePages: Number(head.customMetadata?.pages) || null, price: it.price, login: !u });
  });

  // Short-lived inline stream for the reader (range requests for large books).
  r.on("GET", "/rd/:token", async (c) => {
    const t = await unsign(await appSecret(c.env), c.params.token);
    if (!t || !t.k) throw new HttpError(410, "انتهت صلاحية رابط القراءة، أعد فتح الكتاب");
    let range = c.request.headers.get("range");
    let obj;
    if (t.max) {
      // Sample: never serve past the cut, whatever range is asked.
      const m = /bytes=(\d*)-(\d*)/.exec(range || "");
      const start = m && m[1] ? Math.min(Number(m[1]), t.max - 1) : 0;
      const end = Math.min(m && m[2] ? Number(m[2]) : t.max - 1, t.max - 1);
      obj = await c.env.FILES.get(t.k, { range: { offset: start, length: Math.max(1, end - start + 1) } });
      if (!obj) throw notFound();
      return new Response(obj.body, { status: range ? 206 : 200, headers: new Headers({ "content-type": "audio/mpeg", "cache-control": "private, no-store", "accept-ranges": "bytes", "content-length": String(end - start + 1), ...(range ? { "content-range": `bytes ${start}-${end}/${t.max}` } : {}), "x-content-type-options": "nosniff" }) });
    }
    obj = await c.env.FILES.get(t.k, range ? { range: c.request.headers } : undefined);
    if (!obj) throw notFound();
    const h = new Headers({
      "content-type": t.a ? "audio/mpeg" : "application/pdf", "content-disposition": `inline; filename="${String(t.n || "book").replace(/[^\w.-]/g, "")}.${t.a ? "mp3" : "pdf"}"`,
      "cache-control": "private, no-store", "accept-ranges": "bytes", "x-content-type-options": "nosniff", "x-robots-tag": "noindex",
    });
    if (obj.range && range) {
      const { offset = 0, length = obj.size } = obj.range;
      h.set("content-range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
      h.set("content-length", String(length));
      return new Response(obj.body, { status: 206, headers: h });
    }
    h.set("content-length", String(obj.size));
    return new Response(obj.body, { headers: h });
  });
}
