# سوق بشرى الرقمي — AlBushra Market

Marketplace for Arabic/Sudanese apps, games and books, built from the
"albushra.app → digital market" report. One Cloudflare Worker serves two hosts:

| Host | What |
|---|---|
| `store.albushra.app` (later the apex) | Storefront (server-rendered, SEO, Open Graph, JSON-LD), account area, publisher portal `/publisher` |
| `admin.albushra.app` | Admin dashboard + installable admin phone app (PWA) with instant Web Push |

Stack: Workers + D1 (SQLite) + R2 + Workers Assets, vanilla JS, no build step.
Owner steps (Arabic, phone-only): [`docs/OWNER-STEPS-AR.md`](docs/OWNER-STEPS-AR.md).

## What is in it

- **Trust before publishing** — KYC level 2 (ID + live selfie with a random code) before any submission;
  level 3 (payout account in the same legal name) before selling. ID images live in a private R2 prefix,
  every opening is audited *and the publisher is notified*, files are deleted after the retention period.
- **Review pipeline** (`src/scan/`) — quarantine → automated scan → human checklist → reasoned decision.
  The APK scanner reads the ZIP through R2 range requests (a 500 MB APK never enters memory): binary
  AndroidManifest (package, version, SDKs, permissions, exported components, debuggable/cleartext),
  APK Signing Block v2/v3 + v1 PKCS#7 certificate SHA-256 and subject, dex scan for ad/analytics SDKs,
  leaked secrets and suspicious hosts, dangerous permission combinations, nested executables.
  PDF scan flags JavaScript/auto-run/launch/embedded files. Optional VirusTotal verdicts.
  **Anti-hijack:** package name and signing certificate lock at first approval; any update that differs
  is auto-rejected. Same file from another publisher = piracy flag. Periodic rescans of published work.
- **Money** — Bankak manual transfer with unique transaction numbers, amount check, receipt image;
  append-only ledger (DB triggers), 14-day hold, payouts with TOTP + four-eyes above a threshold,
  refunds that revoke licences and reverse the ledger, commission changes scheduled 30 days ahead.
- **Admin app** — KPI dashboard (gold/navy, SVG charts), queues with SLA timers, review workspace
  (scan report, permission diff vs. previous version, certificate continuity, ownership evidence,
  checklist, templates), KYC with blurred-until-tapped images, payments, refunds, payouts, reports,
  items/publishers, emergency download switch, blocklist, audit log (append-only), team/roles with
  separation of duties, push preferences and quiet hours. Push = VAPID + aes128gcm from the Worker
  (no third-party service); notifications carry actions and set the app-icon badge.
- **Storefront** — trust card on every item (scan result, Arabic permission list, trackers, signing and
  file SHA-256), verified-only reviews, report buttons, signed short-lived download links with the
  entitlement checked server-side, transparency report, policies, help centre, sitemap/robots.

## Develop

```bash
npm ci
npx wrangler d1 migrations apply albushra-market-db --local
npm run dev        # wrangler dev --local --var DEV_MODE:1
npm test           # unit tests (push crypto vs http_ece, RFC 6238, scanners, markdown)
```

`wrangler dev` rewrites the Host to the first route; send `x-dev-host: admin.albushra.app` to reach the
admin app locally (tests do this). Full end-to-end run (19 steps: owner, KYC, real APK upload and scan,
review, hijack attempt, paid book, Bankak proof, duplicate transaction, refund, emergency switch):

```bash
npx wrangler dev --local --var DEV_MODE:1 --var BOOTSTRAP_ADMIN_EMAIL:owner@example.com > dev.log 2>&1 &
BASE=http://localhost:8787 FX=<images> LOG=dev.log APK=<a.apk> APK_OTHER=<b.apk> APK2=<>10MB.apk> PDF=scripts/guide-book.pdf node tests/e2e.mjs
node scripts/demo-data.mjs <icons dir>    # LOCAL ONLY: demo rows for dashboard screenshots
```

`node scripts/try-apk.mjs app.apk` prints what the scanner extracts from any APK.

## Layout

```
src/index.js          host routing, static files, cron (expiry, KYC deletion, SLA alerts, rescans)
src/api/              auth, public, account, publisher, admin
src/scan/             zip (range reads), axml, der, apk, pdf, permissions, pipeline
src/lib/              http, db, crypto (PBKDF2, TOTP, HMAC tokens), push (VAPID/aes128gcm), notify, mail
src/market/           server-rendered storefront pages
src/content/          policies + help (placeholders filled from live settings)
public/               assets, publisher portal, admin app (index, charts, sw, manifest)
migrations/           D1 schema
```
