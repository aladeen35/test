// AlBushra Market — one Worker for two hosts:
//   market (store.albushra.app; beta.albushra.app redirects there): storefront, account, publisher portal
//   admin  (admin.albushra.app): dashboard + installable admin phone app (PWA + push)
import { Router } from "./router.js";
import { errorResponse, html, json, redirect, assertSameOrigin, clientIp, secure, HttpError } from "./lib/http.js";
import { currentSession, tokenSession } from "./lib/auth.js";
import { all, one, run, now, settings, setSetting, parse, limit, auditNow } from "./lib/db.js";
import { authRoutes } from "./api/auth.js";
import { publicRoutes } from "./api/public.js";
import { accountRoutes } from "./api/account.js";
import { publisherRoutes } from "./api/publisher.js";
import { adminRoutes, deleteKycFiles } from "./api/admin.js";
import { pageRoutes } from "./market/pages.js";
import { engageRoutes, engageAdminRoutes } from "./api/engage.js";
import { readerRoutes } from "./api/reader.js";
import { walletRoutes, walletAdminRoutes, autoPayouts } from "./api/wallet.js";
import { contentRoutes, contentAdminRoutes } from "./api/content.js";
import { trustRoutes, trustAdminRoutes } from "./api/trust.js";
import { playRoutes } from "./api/play.js";
import { scanVersion } from "./scan/pipeline.js";
import { notifyStaff } from "./lib/notify.js";
import { makeTranslator, translateHtml } from "../public/assets/i18n/engine.js";
import EN from "../public/assets/i18n/en.js";
const trEN = makeTranslator(EN);

const market = new Router();
authRoutes(market);
publicRoutes(market);
accountRoutes(market);
publisherRoutes(market);
engageRoutes(market);
readerRoutes(market);
walletRoutes(market);
contentRoutes(market);
trustRoutes(market);
playRoutes(market);
pageRoutes(market);

const admin = new Router();
authRoutes(admin);
accountRoutes(admin); // push subscription + notifications for staff devices
adminRoutes(admin);
engageAdminRoutes(admin);
walletAdminRoutes(admin);
contentAdminRoutes(admin);
trustAdminRoutes(admin);

export const isAdminHost = (env, host) => host === (env.ADMIN_HOST || "admin.albushra.app") || host.startsWith("admin.");

export default {
  async fetch(request, env, ctx) {
    const res = await handle(request, env, ctx);
    // English: server pages are translated before they leave (SEO-friendly).
    const url = new URL(request.url);
    const qlang = url.searchParams.get("lang");
    const lang = qlang === "en" || qlang === "ar" ? qlang : (request.headers.get("cookie") || "").match(/(?:^|; )bm_lang=(en|ar)/)?.[1];
    let out = res;
    if (lang === "en" && (res.headers.get("content-type") || "").startsWith("text/html")) {
      const h = new Headers(res.headers);
      h.delete("content-length");
      out = new Response(translateHtml(await res.text(), trEN), { status: res.status, headers: h });
    }
    if (qlang === "en" || qlang === "ar") {
      out = new Response(out.body, out);
      out.headers.append("set-cookie", `bm_lang=${qlang}; Path=/; Max-Age=31536000; SameSite=Lax${env.DEV_MODE ? "" : "; Secure"}`);
    }
    return out;
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(cron(env, ctx));
  },
};

async function handle(request, env, ctx) {
  {
    const url = new URL(request.url);
    // Local dev: wrangler rewrites the Host, so tests pick the host explicitly.
    if (env.DEV_MODE && request.headers.get("x-dev-host")) url.hostname = request.headers.get("x-dev-host");
    if (url.pathname === "/__whoami" && env.DEV_MODE) return new Response(JSON.stringify({ url: request.url, host: request.headers.get("host") }));
    const host = url.hostname.toLowerCase();
    if (host.startsWith("beta.")) {
      const to = new URL(url.pathname + url.search, env.MARKET_ORIGIN || "https://store.albushra.app");
      return new Response(null, { status: 308, headers: { location: to.toString(), "cache-control": "public, max-age=86400" } });
    }
    const adminHost = isAdminHost(env, host);
    if (url.protocol === "http:" && !env.DEV_MODE) { url.protocol = "https:"; return Response.redirect(url.toString(), 301); }
    try {
      // Static files
      if (request.method === "GET" || request.method === "HEAD") {
        const st = await staticFile(request, env, url, adminHost);
        if (st) return st;
      }
      const machine = url.pathname.startsWith("/api/v1/");
      if (url.pathname.startsWith("/api/") && !machine) assertSameOrigin(request, url, !!env.DEV_MODE);
      const c = { env, request, url, ip: clientIp(request), waitUntil: (p) => ctx.waitUntil(p), user: null, params: {} };
      // Publisher API tokens: market host only, and only for publishing endpoints.
      c.user = machine ? null : request.headers.get("authorization") && !adminHost && url.pathname.startsWith("/api/")
        ? await tokenSession(env, request, url)
        : await currentSession(env, request);

      // Optional extra wall for the admin host: Cloudflare Access.
      if (adminHost && env.ACCESS_AUD && !(await accessOk(request, env))) {
        return json({ ok: false, error: "Cloudflare Access login required" }, 401);
      }
      // Public media (icons, screenshots) is served on both hosts.
      const router = adminHost && !url.pathname.startsWith("/m/") ? admin : market;
      const m = router.match(request.method, url.pathname);
      if (m) {
        c.params = m.params;
        return await m.handler(c);
      }
      if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "غير موجود" }, 404);
      if (adminHost) return adminShell(env, url);
      return (await import("./market/pages.js")).notFoundPage(c);
    } catch (e) {
      if (!url.pathname.startsWith("/api/") && e instanceof HttpError && !adminHost) return (await import("./market/pages.js")).errorPage(e);
      return errorResponse(e);
    }
  }
}

async function staticFile(request, env, url, adminHost) {
  if (!env.ASSETS) return null;
  let path = url.pathname;
  if (adminHost) {
    if (path === "/" || path === "/index.html") return null; // shell rendered with nonce-free CSP below
    if (path === "/sw.js") path = "/admin/sw.js";
    else if (path === "/manifest.webmanifest") path = "/admin/manifest.webmanifest";
    else if (/^\/(admin\.(js|css)|charts\.js|ocr\.js|bookprint\.js|icons\/.+)$/.test(path)) path = "/admin" + path;
    else if (!path.startsWith("/assets/") && !path.startsWith("/vendor/")) return null;
  } else {
    if (path.startsWith("/admin/")) return null; // admin files only on the admin host
    if (path === "/publisher" || path === "/publisher/index.html") path = "/publisher/";
    if (!/^\/(assets|vendor|publisher)\//.test(path) && !["/sw.js", "/manifest.webmanifest", "/robots.txt", "/favicon.ico"].includes(path)) {
      if (path === "/.well-known/security.txt") return securityTxt(env);
      return null;
    }
    if (path === "/robots.txt") return null;
  }
  const r = await env.ASSETS.fetch(new Request(new URL(path, url.origin), request));
  if (r.status === 404) return null;
  const h = secure(new Headers(r.headers));
  if (path.endsWith("sw.js")) { h.set("cache-control", "no-cache"); h.set("service-worker-allowed", "/"); }
  else if (/\.(js|css|woff2|png|svg|webp)$/.test(path)) h.set("cache-control", "public, max-age=3600");
  if (path.endsWith("index.html")) h.set("cache-control", "no-cache");
  return new Response(r.body, { status: r.status, headers: h });
}

async function adminShell(env, url) {
  const r = await env.ASSETS.fetch(new Request(new URL("/admin/", url.origin)));
  const h = secure(new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "x-robots-tag": "noindex, nofollow" }));
  return new Response(r.body, { headers: h });
}

function securityTxt(env) {
  const exp = new Date(Date.now() + 300 * 86400e3).toISOString();
  return new Response(`Contact: mailto:security@albushra.app\nExpires: ${exp}\nPreferred-Languages: ar, en\nPolicy: https://albushra.app/help/security\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}

// Cloudflare Access JWT check (same scheme as the albushra.app dashboard).
let certCache = null;
async function accessOk(request, env) {
  const tok = request.headers.get("cf-access-jwt-assertion") || (request.headers.get("cookie") || "").match(/CF_Authorization=([^;]+)/)?.[1];
  if (!tok) return false;
  try {
    const [h, p, s] = tok.split(".");
    const dec = (x) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(x.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0))));
    const header = dec(h), payload = dec(p);
    const auds = [].concat(payload.aud);
    if (!auds.includes(env.ACCESS_AUD) || payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}` || payload.exp < Date.now() / 1000) return false;
    if (!certCache || certCache.at < Date.now() - 3600e3) certCache = { at: Date.now(), keys: (await (await fetch(`https://${env.ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs`)).json()).keys };
    const jwk = certCache.keys.find((k) => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const sig = Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(`${h}.${p}`));
  } catch {
    return false;
  }
}

export async function cron(env, ctx) {
  const t = now();
  const s = await settings(env, true);
  // 1) unpaid orders expire
  await run(env, "UPDATE orders SET status = 'cancelled', note = 'انتهت مهلة الدفع' WHERE status = 'awaiting_payment' AND expires_at < ?", t);
  // 2) identity documents are deleted after the retention period
  const keep = Number(s.kyc_retention_days) * 86400e3;
  for (const k of await all(env, "SELECT * FROM kyc_cases WHERE status IN ('approved','rejected') AND files_deleted_at IS NULL AND decided_at < ? LIMIT 50", t - keep)) await deleteKycFiles(env, k);
  // drafts abandoned for 7 days lose their uploaded images too
  for (const k of await all(env, "SELECT * FROM kyc_cases WHERE status = 'draft' AND created_at < ? AND files_deleted_at IS NULL LIMIT 50", t - 7 * 86400e3)) await deleteKycFiles(env, k);
  // 3) SLA alerts (once a day per item)
  const sla = Number(s.review_sla_hours) * 3600e3;
  for (const v of await all(env, "SELECT v.id, i.title FROM versions v JOIN items i ON i.id = v.item_id WHERE v.stage = 'human_review' AND v.submitted_at < ? LIMIT 20", t - sla * 0.8)) {
    if (await limit(env, `sla:${v.id}`, 1, 86400e3)) await notifyStaff(env, ctx, "submission.sla", `اقتربت/تجاوزت مهلة المراجعة: «${v.title}»`, `المهلة المعلنة ${s.review_sla_hours} ساعة`, `/review/${v.id}`);
  }
  const ksla = Number(s.kyc_sla_hours) * 3600e3;
  for (const k of await all(env, "SELECT k.id, p.store_name FROM kyc_cases k LEFT JOIN publishers p ON p.user_id = k.user_id WHERE k.status = 'pending' AND k.created_at < ? LIMIT 20", t - ksla * 0.8)) {
    if (await limit(env, `ksla:${k.id}`, 1, 86400e3)) await notifyStaff(env, ctx, "kyc.sla", `طلب توثيق يقترب من المهلة: ${k.store_name || ""}`, `المهلة ${s.kyc_sla_hours} ساعة`, `/kyc/${k.id}`);
  }
  try { await autoPayouts(env, ctx); } catch (e) { console.error("autoPayouts", e); }
  await run(env, "UPDATE topups SET status = 'cancelled', note = 'انتهت مهلة الدفع' WHERE status = 'awaiting_payment' AND expires_at < ?", t);
  // 4) scheduled commission change (announced 30 days ahead)
  if (s.commission_next && Number(s.commission_next_at) <= t) {
    await setSetting(env, "commission_pct", s.commission_next);
    await run(env, "DELETE FROM settings WHERE key IN ('commission_next','commission_next_at')");
    await auditNow(env, null, "settings.commission_applied", "system", { pct: s.commission_next });
  }
  // 5) stuck scans, pending multi-engine verdicts, periodic rescans of published work
  for (const v of await all(env, "SELECT id FROM versions WHERE stage = 'scanning' AND submitted_at < ? LIMIT 3", t - 20 * 60e3)) await scanVersion(env, ctx, v.id);
  if (env.VT_API_KEY) {
    for (const v of await all(env, "SELECT id, stage FROM versions WHERE stage IN ('human_review','approved') AND json_extract(scan_json, '$.virustotal.status') = 'pending' AND scanned_at < ? LIMIT 3", t - 15 * 60e3))
      await scanVersion(env, ctx, v.id, { rescan: true });
  }
  for (const v of await all(env, "SELECT id FROM versions WHERE stage = 'approved' AND scanned_at < ? ORDER BY scanned_at ASC LIMIT 2", t - 7 * 86400e3)) await scanVersion(env, ctx, v.id, { rescan: true });
  // 6) housekeeping
  await run(env, "DELETE FROM sessions WHERE expires_at < ?", t);
  await run(env, "DELETE FROM rate_limits WHERE reset_at < ?", t - 86400e3);
  await run(env, "DELETE FROM notifications WHERE created_at < ? AND (read_at IS NOT NULL OR user_id IS NULL)", t - 120 * 86400e3);
}
