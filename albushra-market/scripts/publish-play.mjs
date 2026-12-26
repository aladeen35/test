// Publishes Al-Bushra's Google Play apps (catalog/play-apps.json) to the market with the
// house store's publisher token: links-only pages for apps not hosted here, and Play
// links added to apps already published with an APK. Idempotent (upsert by package).
//   MARKET_PUBLISHER_TOKEN=bmk_... node scripts/publish-play.mjs [--base https://store.albushra.app] [--only pkg1,pkg2] [--dry]
import { readFileSync, existsSync, appendFileSync } from "node:fs";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg("base", process.env.MARKET_BASE || "https://store.albushra.app").replace(/\/$/, "");
const ONLY = (arg("only", process.env.MARKET_ONLY || "") || "").split(",").map((s) => s.trim()).filter(Boolean);
const DRY = process.argv.includes("--dry");
const TOKEN = process.env.MARKET_PUBLISHER_TOKEN;
const DEV_HOST = process.env.MARKET_DEV_HOST;
const root = new URL("..", import.meta.url);
const cat = JSON.parse(readFileSync(new URL("catalog/play-apps.json", root), "utf8"));
if (!TOKEN && !DRY) throw new Error("MARKET_PUBLISHER_TOKEN is not set");

async function api(path, { method = "GET", body, raw, type } = {}) {
  const headers = { "x-bushra": "1", authorization: `Bearer ${TOKEN}` };
  if (DEV_HOST) headers["x-dev-host"] = DEV_HOST;
  let payload;
  if (raw) { payload = raw; headers["content-type"] = type; } else if (body !== undefined) { payload = JSON.stringify(body); headers["content-type"] = "application/json"; }
  const r = await fetch(BASE + path, { method, headers, body: payload });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(`${method} ${path} -> ${r.status}: ${d.error || ""}`);
  return d;
}
const file = (p) => new URL(p, root);
const media = async (p) => (await api("/api/upload?purpose=media", { method: "POST", raw: readFileSync(file(p)), type: p.endsWith(".png") ? "image/png" : "image/webp" })).key;

const results = [];
for (const a of cat.apps.filter((x) => !ONLY.length || ONLY.includes(x.package))) {
  const row = { package: a.package, title: a.title || "(existing page)" };
  try {
    for (const p of [a.icon, ...(a.shots || [])].filter(Boolean)) if (!existsSync(file(p))) throw new Error(`missing image ${p}`);
    if (DRY) { row.result = "dry run: data and images OK"; results.push(row); console.log(`✓ ${a.package} — ${row.result}`); continue; }
    const body = { package: a.package, mode: a.mode || "testing", group: a.group === null ? null : a.group || cat.group };
    if (!a.existing) Object.assign(body, {
      slug: a.slug, type: a.type, category: a.category, age: a.age, title: a.title, summary: a.summary,
      description: `${a.description}\n\n${cat.joinText}`, icon: a.icon ? await media(a.icon) : undefined,
      shots: await Promise.all((a.shots || []).map(media)),
    });
    const r = await api("/api/publisher/external", { method: "POST", body });
    row.result = { created: "page created", updated: "page updated", links_added: "Play links added to the existing page" }[r.kind] || r.kind;
    row.url = `${BASE}/${a.type || "app"}/${r.slug}`;
  } catch (e) {
    row.result = `FAILED: ${e.message}`;
    process.exitCode = 1;
  }
  results.push(row);
  console.log(`${String(row.result).startsWith("FAILED") ? "✗" : "✓"} ${a.package} — ${row.result}`);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## صفحات Google Play في سوق بشرى\n\n| الحزمة | الاسم | النتيجة |\n|---|---|---|\n${results.map((r) => `| ${r.package} | ${r.title} | ${r.result} |`).join("\n")}\n`);
