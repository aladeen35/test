// Publishes Al-Bushra Technology's own apps (catalog/our-apps.json) through the
// normal publisher API, so every APK goes through the same scan + human review.
//   MARKET_PUBLISHER_TOKEN=bmk_... node scripts/publish-our-apps.mjs [--base https://store.albushra.app] [--only bushra,jenan] [--dry]
// Idempotent: an app already in review, or already published at the same
// versionCode, is skipped; a draft or "changes requested" version is reused.
import { readFileSync, writeFileSync, existsSync, mkdirSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { analyzeApk } from "../src/scan/apk.js";
import { bytesReader } from "../src/scan/zip.js";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = (arg("base", process.env.MARKET_BASE || "https://store.albushra.app")).replace(/\/$/, "");
const ONLY = (arg("only", process.env.MARKET_ONLY || "") || "").split(",").map((s) => s.trim()).filter(Boolean);
const DRY = process.argv.includes("--dry");
const TOKEN = process.env.MARKET_PUBLISHER_TOKEN;
const DEV_HOST = process.env.MARKET_DEV_HOST; // local tests only
const root = new URL("..", import.meta.url);
const catalog = JSON.parse(readFileSync(new URL("catalog/our-apps.json", root), "utf8"));
const cacheDir = new URL("catalog/.cache/", root);
mkdirSync(cacheDir, { recursive: true });
if (!TOKEN && !DRY) throw new Error("MARKET_PUBLISHER_TOKEN is not set (create it in the publisher portal: ملف المتجر ← مفاتيح النشر الآلي)");

async function api(path, { method = "GET", body, raw, type } = {}) {
  const headers = { "x-bushra": "1", authorization: `Bearer ${TOKEN}` };
  if (DEV_HOST) headers["x-dev-host"] = DEV_HOST;
  let payload;
  if (raw) { payload = raw; headers["content-type"] = type || "application/octet-stream"; }
  else if (body !== undefined) { payload = JSON.stringify(body); headers["content-type"] = "application/json"; }
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(BASE + path, { method, headers, body: payload });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.ok !== false) return d;
    if (attempt < 4 && (r.status >= 500 || r.status === 429)) { await new Promise((s) => setTimeout(s, 2000 * attempt)); continue; }
    const e = new Error(`${method} ${path} -> ${r.status}: ${d.error || ""}${d.missing ? " (" + d.missing.join("، ") + ")" : ""}`);
    e.status = r.status;
    throw e;
  }
}

async function getApk(app) {
  // An APK built earlier in the same CI run (the store app itself): pinned by its signing certificate.
  if (app.apk.file) {
    const bytes = new Uint8Array(readFileSync(new URL(app.apk.file, root)));
    const scan = await analyzeApk(bytesReader(bytes), bytes.length);
    if (scan.manifest.package !== app.apk.package) throw new Error(`package is ${scan.manifest.package}, catalog says ${app.apk.package}`);
    if (app.apk.cert && scan.signing.certSha256 !== app.apk.cert) throw new Error(`signing certificate changed (got ${scan.signing.certSha256}): the store app must keep its key`);
    const red = scan.findings.filter((f) => f.level === "red");
    if (red.length) throw new Error("local scan found red issues: " + red.map((f) => f.ar).join(" • "));
    return { bytes, versionCode: scan.manifest.versionCode, versionName: scan.manifest.versionName, cert: scan.signing.certSha256 };
  }
  const file = new URL(`${app.id}.apk`, cacheDir);
  let bytes = existsSync(file) ? new Uint8Array(readFileSync(file)) : null;
  const sha = (b) => createHash("sha256").update(b).digest("hex");
  if (!bytes || sha(bytes) !== app.apk.sha256) {
    const r = await fetch(app.apk.url, { redirect: "follow" });
    if (!r.ok) throw new Error(`download ${app.apk.url} -> ${r.status}`);
    bytes = new Uint8Array(await r.arrayBuffer());
    writeFileSync(file, bytes);
  }
  const got = sha(bytes);
  if (got !== app.apk.sha256) throw new Error(`APK fingerprint changed (got ${got}). If this is a new release you made, update apk.sha256 in catalog/our-apps.json`);
  const scan = await analyzeApk(bytesReader(bytes), bytes.length);
  if (scan.manifest.package !== app.apk.package) throw new Error(`package is ${scan.manifest.package}, catalog says ${app.apk.package}`);
  const red = scan.findings.filter((f) => f.level === "red");
  if (red.length) throw new Error("local scan found red issues: " + red.map((f) => f.ar).join(" • "));
  return { bytes, versionCode: scan.manifest.versionCode, versionName: scan.manifest.versionName, cert: scan.signing.certSha256 };
}

async function upload(vid, bytes, name) {
  const s = await api(`/api/publisher/versions/${vid}/upload`, { method: "POST", body: { fileName: name, size: bytes.length } });
  for (let n = 1; n <= s.parts; n++) {
    await api(`/api/publisher/uploads/${s.uploadId}/${n}`, { method: "PUT", raw: bytes.subarray((n - 1) * s.partSize, Math.min(n * s.partSize, bytes.length)) });
  }
  await api(`/api/publisher/uploads/${s.uploadId}/complete`, { method: "POST", body: {} });
  return s.parts;
}
async function media(app) {
  const dir = new URL(`catalog/media/${app.id}/`, root);
  const put = async (f) => (await api("/api/upload?purpose=media", { method: "POST", raw: readFileSync(new URL(f, dir)), type: "image/webp" })).key;
  const icon = await put("icon.webp");
  const shots = [];
  for (let i = 1; i <= 8 && existsSync(new URL(`shot-${i}.webp`, dir)); i++) shots.push(await put(`shot-${i}.webp`));
  return { icon, shots };
}

const results = [];
const me = DRY ? null : await api("/api/auth/me");
if (me && (!me.publisher || me.publisher.level < 2)) throw new Error("this token's store is not a verified publisher (level 2)");
if (me) console.log(`store: ${me.publisher.store_name} (${me.publisher.slug}) → ${BASE}`);
const overview = DRY ? { items: [] } : await api("/api/publisher/overview");

for (const app of catalog.apps.filter((a) => !ONLY.length || ONLY.includes(a.id))) {
  const row = { app: app.id, title: app.title };
  try {
    const apk = await getApk(app);
    row.version = `${apk.versionName} (${apk.versionCode})`;
    if (DRY) { row.result = "dry run: APK verified"; results.push(row); console.log(`✓ ${app.id} ${row.version} — ${row.result}`); continue; }
    const existing = overview.items.find((i) => i.slug === app.id);
    let vid;
    if (!existing) {
      const r = await api("/api/publisher/items", { method: "POST", body: { type: app.type, category: app.category, title: app.title, slug: app.id } });
      vid = r.versionId;
    } else {
      const latest = existing.latest;
      if (latest && ["scanning", "human_review"].includes(latest.stage)) { row.result = "skipped: already in review"; results.push(row); console.log(`– ${app.id} ${row.version} — ${row.result}`); continue; }
      if (latest && ["draft", "changes_requested"].includes(latest.stage)) vid = latest.id;
      else {
        if (latest && latest.stage === "approved") {
          const v = (await api(`/api/publisher/versions/${latest.id}`)).version;
          if (v.versionCode === apk.versionCode) { row.result = "skipped: this version is already published"; results.push(row); console.log(`– ${app.id} ${row.version} — ${row.result}`); continue; }
        }
        vid = (await api(`/api/publisher/items/${existing.id}/versions`, { method: "POST", body: {} })).versionId;
      }
    }
    row.parts = await upload(vid, apk.bytes, `${app.id}-${apk.versionName}.apk`);
    const m = await media(app);
    await api(`/api/publisher/versions/${vid}`, {
      method: "PUT",
      body: {
        meta: { title: app.title, category: app.category, summary: app.summary, description: app.description, price: app.price || 0, age: app.age || "4+", disclosures: app.disclosures, icon: m.icon, shots: m.shots, video: app.video || null },
        releaseNotes: app.releaseNotes || "",
        ownership: { playUrl: app.ownership.playUrl || "", repoUrl: app.ownership.repoUrl || "", siteUrl: app.ownership.siteUrl || "", note: app.ownership.note, assets: app.ownership.assets || "" },
      },
    });
    await api(`/api/publisher/versions/${vid}/submit`, { method: "POST", body: { declare: true } });
    row.result = "submitted for review";
    row.version_id = vid;
  } catch (e) {
    row.result = `FAILED: ${e.message}`;
    process.exitCode = 1;
  }
  results.push(row);
  console.log(`${row.result.startsWith("FAILED") ? "✗" : "✓"} ${app.id} ${row.version || ""} — ${row.result}`);
}

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## نشر تطبيقات البشرى على السوق\n\n| التطبيق | الإصدار | النتيجة |\n|---|---|---|\n${results.map((r) => `| ${r.title} | ${r.version || "—"} | ${r.result} |`).join("\n")}\n\nبعد الإرسال: افتح تطبيق الإدارة ← مراجعة الأعمال واعتمد كل عمل.\n`);
}
