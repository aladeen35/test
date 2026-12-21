// Browses every screen in English and lists any interface text still in Arabic.
//   BASE=... ADMIN_TOTP=... PUB_TOTP=... OUT=missing.json node tests/i18n-crawl.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { totp } from "../src/lib/crypto.js";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.env.BASE || "http://localhost:8787";
const found = new Map();
const AR = /[؀-ۿ]/;

async function collect(page, where) {
  await page.waitForTimeout(700);
  const list = await page.evaluate(() => {
    const out = [];
    const skip = (el) => el.closest("[data-no-tr],script,style,textarea,.ti,.pb,.imeta h1,.isum,.desc,.istore,.store-h h1,.feed small,.qc b,.qrow b,.reviews p,.rname,.hash,.code,.cb,.shots,.kv dd,.tl,.findings,.li b,.li small");
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = tw.nextNode())) { const t = n.nodeValue.replace(/\s+/g, " ").trim(); if (t && n.parentElement && !skip(n.parentElement)) out.push(t); }
    document.querySelectorAll("[placeholder],[title],[aria-label]").forEach((e) => { if (skip(e)) return; for (const a of ["placeholder", "title", "aria-label"]) { const v = e.getAttribute(a); if (v) out.push(v.trim()); } });
    return out;
  });
  for (const t of list) if (AR.test(t)) { if (!found.has(t)) found.set(t, where); }
}

const browser = await chromium.launch();
const mk = async (admin) => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en", extraHTTPHeaders: admin ? { "x-dev-host": "admin.albushra.app" } : {} });
  await c.addInitScript(() => { localStorage.setItem("bm_seen", "1"); sessionStorage.setItem("bm_splash", "1"); localStorage.setItem("bm_lang", "en"); });
  await c.addCookies([{ name: "bm_lang", value: "en", url: BASE }]);
  return c;
};

// storefront (anonymous)
let c = await mk(false), p = await c.newPage();
for (const path of ["/", "/apps", "/games", "/books", "/category/islamic", "/search?q=العاب", "/transparency", "/help", "/help/safe-download", "/contact", "/login", "/register", "/forgot", "/store/atheer-studio", "/collection/week-picks", "/android", "/offline", "/gift/AAAA-BBBB-CCCC", "/nope"]) {
  await p.goto(BASE + path); await collect(p, path);
}
await p.goto(BASE + "/games"); await p.click(".gcard >> nth=0"); await collect(p, "item");
await p.goto(BASE + "/books"); if (await p.locator(".gcard").count()) { await p.click(".gcard >> nth=0"); await collect(p, "book"); }
await p.goto(BASE + "/store/atheer-studio"); if (await p.locator(".bnd").count()) { await p.click(".bnd >> nth=0"); await collect(p, "bundle"); }
await p.goto(BASE + "/"); await p.fill("header.top input[name=q]", "اثير"); await p.waitForTimeout(900); await collect(p, "suggest");
// buyer area
await p.goto(BASE + "/login"); await p.fill("[name=email]", "fan@example.com"); await p.fill("[name=password]", "Strong-pass-2026!"); await p.click("button.primary"); await p.waitForTimeout(800);
for (const path of ["/account", "/account/library", "/account/orders", "/account/notifications", "/account/wishlist", "/account/following", "/account/wallet", "/account/lists", "/account/kids", "/account/support", "/account/settings"]) { await p.goto(BASE + path); await collect(p, path); }
await p.goto(BASE + "/account/orders"); if (await p.locator(".li").count()) { await p.click(".li >> nth=0"); await collect(p, "order"); }
await c.close();

// publisher portal
c = await mk(false); p = await c.newPage();
await p.goto(BASE + "/login?next=/publisher"); await p.fill("[name=email]", "publisher@example.com"); await p.fill("[name=password]", "Strong-pass-2026!"); await p.click("button.primary");
await p.waitForTimeout(600); if (await p.locator("#totp:not([hidden])").count()) { await p.fill("[name=code]", await totp(process.env.PUB_TOTP)); await p.click("button.primary"); }
await p.waitForTimeout(800);
for (const h of ["#/", "#/stats", "#/new", "#/reviews", "#/offers", "#/promote", "#/verify", "#/earnings", "#/store"]) { await p.goto(BASE + "/publisher" + h); await collect(p, "publisher" + h); }
await p.goto(BASE + "/publisher#/"); await p.waitForTimeout(600); if (await p.locator(".li").count()) { await p.click(".li >> nth=0"); await collect(p, "publisher-version"); for (const t of ["details", "media", "own"]) { const u = p.url().replace(/\/(file|details|media|own)$/, ""); } }
await c.close();

// admin
c = await mk(true); p = await c.newPage();
await p.goto(BASE + "/"); await p.fill("[name=email]", "owner@example.com"); await p.fill("[name=password]", "Strong-pass-2026!"); await p.fill("[name=code]", await totp(process.env.ADMIN_TOTP)); await p.click("button.primary"); await p.waitForSelector(".kpis");
await collect(p, "admin-dashboard");
for (const path of ["/review", "/review?stage=approved", "/review?stage=auto_rejected", "/kyc", "/kyc?status=approved", "/payments", "/payments?status=paid", "/refunds", "/refunds?status=approved", "/payouts", "/reports", "/items", "/publishers", "/support", "/audit", "/team", "/settings", "/feed", "/more", "/collections", "/prereg", "/promotions", "/topups?status=paid", "/fraud"]) {
  await p.goto(BASE + path); await p.waitForTimeout(500); await collect(p, "admin" + path);
}
await p.goto(BASE + "/review"); await p.waitForTimeout(600); if (await p.locator(".qc").count()) { await p.click(".qc >> nth=0"); await p.waitForSelector(".ws"); await collect(p, "admin-review-one"); }
await p.goto(BASE + "/review?stage=approved"); await p.click(".qc >> nth=0"); await p.waitForSelector(".ws"); await collect(p, "admin-review-approved");
await p.goto(BASE + "/kyc?status=approved"); if (await p.locator(".qc").count()) { await p.click(".qc >> nth=0"); await p.waitForTimeout(800); await collect(p, "admin-kyc-one"); }
await browser.close();
const out = [...found.entries()].map(([t, w]) => ({ t, w }));
writeFileSync(process.env.OUT || "missing.json", JSON.stringify(out, null, 1));
console.log(`untranslated Arabic texts: ${out.length}`);
