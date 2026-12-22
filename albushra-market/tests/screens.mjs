// Screenshots of the main screens (phone 390x844 + desktop), for review.
//   BASE=... OUT=... ADMIN_TOTP=<secret> node tests/screens.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { totp } from "../src/lib/crypto.js";
const BASE = process.env.BASE || "http://localhost:8787", OUT = process.env.OUT || "shots";
const browser = await chromium.launch();
const errors = [];
async function ctx(opts, admin) {
  const c = await browser.newContext({ locale: "ar", ...opts, extraHTTPHeaders: admin ? { "x-dev-host": "admin.albushra.app" } : {} });
  return c;
}
async function shot(page, name, full = false) { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); console.log("📸", name); }
function watch(page, tag) { page.on("console", (m) => { if (m.type() === "error") errors.push(`${tag}: ${m.text()}`); }); page.on("pageerror", (e) => errors.push(`${tag}: ${e.message}`)); }

const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

// Admin (desktop)
const ad = await ctx(desk, true);
const a = await ad.newPage(); watch(a, "admin-desk");
await a.goto(BASE + "/");
await a.fill("[name=email]", "owner@example.com");
await a.fill("[name=password]", "Strong-pass-2026!");
await a.fill("[name=code]", await totp(process.env.ADMIN_TOTP));
await a.click("button.primary");
await a.waitForSelector(".kpis");
await shot(a, "admin-desktop-dashboard", true);
await a.goto(BASE + "/review"); await a.waitForSelector(".qc");
await shot(a, "admin-desktop-queue");
await a.click(".qc.red"); await a.waitForSelector(".ws");
await shot(a, "admin-desktop-review-red", true);
await a.goto(BASE + "/review?stage=approved"); await a.waitForSelector(".qc");
await a.click(".qc:has-text('أثير')"); await a.waitForSelector(".ws");
await shot(a, "admin-desktop-review-real-apk", true);
const cookies = await ad.cookies();

// Admin (phone app)
const ap = await ctx(phone, true); await ap.addCookies(cookies);
const p = await ap.newPage(); watch(p, "admin-phone");
await p.goto(BASE + "/"); await p.waitForSelector(".kpis");
await shot(p, "admin-phone-dashboard");
await shot(p, "admin-phone-dashboard-full", true);
await p.goto(BASE + "/review"); await p.waitForSelector(".qc");
await shot(p, "admin-phone-queue");
await p.goto(BASE + "/payments"); await p.waitForSelector(".qc");
await shot(p, "admin-phone-payments");
await p.goto(BASE + "/kyc"); await p.waitForSelector(".qc");
await shot(p, "admin-phone-kyc");
await p.goto(BASE + "/settings"); await p.waitForSelector(".panel");
await shot(p, "admin-phone-settings");

// Storefront
const mk = await ctx(phone);
const m = await mk.newPage(); watch(m, "market");
await m.goto(BASE + "/"); await shot(m, "market-phone-home"); await shot(m, "market-phone-home-full", true);
await m.goto(BASE + "/game/item"); // fallback 404 check
await m.goto(BASE + "/games"); await m.click(".card >> nth=0"); await m.waitForSelector(".trust");
await shot(m, "market-phone-item");
await m.locator("#trust").scrollIntoViewIfNeeded(); await shot(m, "market-phone-trustcard");
const md = await ctx(desk);
const m2 = await md.newPage(); watch(m2, "market-desk");
await m2.goto(BASE + "/"); await shot(m2, "market-desktop-home");
await m2.goto(BASE + "/transparency"); await shot(m2, "market-desktop-transparency");

// Publisher portal (phone)
const pc = await ctx(phone);
const pp = await pc.newPage(); watch(pp, "publisher");
await pp.goto(BASE + "/login?next=/publisher");
await pp.fill("[name=email]", "publisher@example.com"); await pp.fill("[name=password]", "Strong-pass-2026!"); await pp.click("button.primary");
await pp.waitForTimeout(800);
if (await pp.locator("#totp:not([hidden])").count()) { console.log("publisher needs totp — skipped"); }
await browser.close();
if (errors.length) { console.log("console errors:\n" + [...new Set(errors)].join("\n")); process.exitCode = 1; }
