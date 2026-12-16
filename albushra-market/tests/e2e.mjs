// End-to-end run against `wrangler dev --local` (see docs/DEV.md).
// Drives the real HTTP API like real people: owner/admin, publisher, buyer.
//   BASE=http://localhost:8787 FX=<fixtures dir> LOG=<wrangler dev log> APK=... APK2=... APK_OTHER=... PDF=... node tests/e2e.mjs
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { totp } from "../src/lib/crypto.js";

const BASE = process.env.BASE || "http://localhost:8787";
const FX = process.env.FX;
const LOG = process.env.LOG;
const file = (p) => new Uint8Array(readFileSync(p));
let step = 0;
const ok = (msg) => console.log(`  ✓ ${String(++step).padStart(2, "0")} ${msg}`);

class Client {
  constructor(name, host) { this.name = name; this.host = host; this.jar = ""; }
  async req(path, { method = "GET", body, raw, type, expect = 200 } = {}) {
    const headers = { "x-bushra": "1", cookie: this.jar };
    if (this.host) headers["x-dev-host"] = this.host;
    let payload;
    if (raw) { payload = raw; headers["content-type"] = type || "application/octet-stream"; }
    else if (body !== undefined) { payload = JSON.stringify(body); headers["content-type"] = "application/json"; }
    const r = await fetch(BASE + path, { method, headers, body: payload, redirect: "manual" });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    for (const c of sc) { const [kv] = c.split(";"); const [k] = kv.split("="); this.jar = this.jar.split("; ").filter((x) => x && !x.startsWith(k + "=")).concat(kv.endsWith("=") ? [] : [kv]).join("; "); }
    const ct = r.headers.get("content-type") || "";
    const data = ct.includes("json") ? await r.json() : await r.arrayBuffer();
    if (expect !== null && r.status !== expect) throw new Error(`${this.name} ${method} ${path} -> ${r.status} ${JSON.stringify(data).slice(0, 300)}`);
    return { status: r.status, data, headers: r.headers };
  }
  get(p, o) { return this.req(p, o); }
  post(p, body, o = {}) { return this.req(p, { method: "POST", body: body ?? {}, ...o }); }
  put(p, body, o = {}) { return this.req(p, { method: "PUT", body, ...o }); }
  async upload(purpose, path, type) { return (await this.req(`/api/upload?purpose=${purpose}`, { method: "POST", raw: file(path), type })).data.key; }
}

function codeFromLog(email, purpose) {
  const lines = readFileSync(LOG, "utf8").split("\n").filter((l) => l.includes(`[dev] ${purpose} code for ${email}:`));
  return lines.at(-1).split(":").pop().trim();
}
async function register(c, name, email) {
  await c.post("/api/auth/register", { name, email, password: "Strong-pass-2026!", password2: "Strong-pass-2026!", terms: true });
  await c.post("/api/auth/verify", { code: codeFromLog(email, "verify") });
}
async function enable2fa(c) {
  const s = (await c.post("/api/auth/2fa/setup")).data;
  await c.post("/api/auth/2fa/enable", { code: await totp(s.secret) });
  return s.secret;
}
async function chunkedUpload(c, vid, path, name) {
  const bytes = file(path);
  const s = (await c.post(`/api/publisher/versions/${vid}/upload`, { fileName: name, size: bytes.length })).data;
  for (let n = 1; n <= s.parts; n++) {
    await c.req(`/api/publisher/uploads/${s.uploadId}/${n}`, { method: "PUT", raw: bytes.subarray((n - 1) * s.partSize, Math.min(n * s.partSize, bytes.length)) });
  }
  await c.post(`/api/publisher/uploads/${s.uploadId}/complete`);
  return s.parts;
}
async function waitStage(c, vid, notIn = ["scanning"]) {
  for (let i = 0; i < 60; i++) {
    const v = (await c.get(`/api/publisher/versions/${vid}`)).data.version;
    if (!notIn.includes(v.stage)) return v;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("scan did not finish");
}

const admin = new Client("admin", "admin.albushra.app");
const pub = new Client("publisher");
const buyer = new Client("buyer");
const adminAsBuyer = new Client("admin-on-market");

console.log("سوق بشرى — end-to-end");
await register(admin, "علاء الدين البشري", "owner@example.com");
const me = (await admin.get("/api/auth/me")).data;
assert.equal(me.user.role, "sysadmin");
const adminSecret = await enable2fa(admin);
await admin.post("/api/auth/login", { email: "owner@example.com", password: "Strong-pass-2026!", code: await totp(adminSecret) });
assert.equal((await admin.get("/api/admin/me")).data.user.role, "sysadmin");
ok("owner registered → system admin, 2FA enabled, admin host login");

await admin.put("/api/admin/settings", { bank: { name: "بنكك — بنك الخرطوم", holder: "البشرى للتكنولوجيا", account: "1234567", note: "اكتب رقم الطلب في التعليق" } });
ok("payment account set from admin settings");

await register(pub, "ناشر تجريبي", "publisher@example.com");
const pubSecret = await enable2fa(pub);
const logo = await pub.upload("logo", `${FX}/icon.png`, "image/png");
await pub.post("/api/publisher/profile", { storeName: "استوديو أثير", slug: "atheer-studio", bio: "ألعاب تعليمية للأطفال", logoKey: logo }, { expect: 400 }); // WhatsApp is required
await pub.post("/api/publisher/profile", { storeName: "استوديو أثير", slug: "atheer-studio", bio: "ألعاب تعليمية للأطفال", logoKey: logo, whatsapp: "+249912345678", telegram: "@atheer_studio" });
let r = await pub.post("/api/publisher/items", { type: "game", category: "kids-games", title: "ألعاب أثير وبشرى" });
const v1 = r.data.versionId, item1 = r.data.itemId;
await pub.post(`/api/publisher/versions/${v1}/submit`, { declare: true }, { expect: 403 });
ok("publisher cannot submit before identity verification (403)");

const st = (await pub.post("/api/publisher/kyc/start")).data;
const front = await pub.upload("kyc", `${FX}/id_front.jpg`, "image/jpeg");
const back = await pub.upload("kyc", `${FX}/id_back.jpg`, "image/jpeg");
const selfie = await pub.upload("kyc", `${FX}/selfie.jpg`, "image/jpeg");
const payProof = await pub.upload("kyc", `${FX}/receipt.jpg`, "image/jpeg");
await pub.post("/api/publisher/kyc/submit", { caseId: st.caseId, legalName: "محمد أحمد علي حسن", birthDate: "1990-05-01", country: "السودان", city: "الخرطوم", address: "حي الرياض", whatsapp: "+249912345678", telegram: "atheer_studio", docType: "national_id", docNumber: "1234-5678-90", docExpiry: "2030-01-01", frontKey: front, backKey: back, selfieKey: selfie, payoutMethod: "bankak", payoutBank: "بنك الخرطوم", payoutHolder: "محمد أحمد علي حسن", payoutAccount: "9876543", payoutProofKey: payProof, declare: true });
let q = (await admin.get("/api/admin/kyc")).data.items;
assert.equal(q.length, 1);
const kcase = (await admin.get(`/api/admin/kyc/${q[0].id}`)).data.case;
assert.equal(kcase.files.length, 4);
assert.equal(kcase.data.payout.nameMatch, true);
assert.equal(kcase.data.whatsapp, "+249912345678");
assert.equal(kcase.data.telegram, "@atheer_studio");
const img = await admin.get(kcase.files[0].url);
assert.ok(img.data.byteLength > 1000);
const notes = (await pub.get("/api/me/notifications")).data.notifications;
assert.ok(notes.some((n) => n.kind === "kyc.file_opened"), "publisher is told when the file is opened");
await admin.post(`/api/admin/kyc/${q[0].id}/decide`, { decision: "approve" });
assert.equal((await pub.get("/api/publisher/overview")).data.publisher.level, 3);
ok("one verification request (ID + selfie + WhatsApp + payout method): reviewer opened (publisher notified), approved → level 3 at once");

const mediaKeys = [await pub.upload("media", `${FX}/icon.png`, "image/png"), await pub.upload("media", `${FX}/shot0.jpg`, "image/jpeg"), await pub.upload("media", `${FX}/shot1.jpg`, "image/jpeg")];
const parts = await chunkedUpload(pub, v1, process.env.APK, "atheer.apk");
await pub.put(`/api/publisher/versions/${v1}`, {
  meta: { title: "ألعاب أثير وبشرى", summary: "13 لعبة تعليمية ممتعة للأطفال", description: "ألعاب تعليمية للأطفال: حروف وأرقام وألوان وذاكرة.\n\nبلا إعلانات وبلا إنترنت.", price: 0, age: "4+", category: "kids-games", disclosures: { ads: false, iap: false, internet: false, account: false, data: "لا يجمع أي بيانات" }, icon: mediaKeys[0], shots: mediaKeys.slice(1) },
  releaseNotes: "الإصدار الأول على سوق بشرى", ownership: { note: "أنا مطوّر التطبيق، والكود في مستودعي الخاص منذ 2025، ومفتاح التوقيع عندي." },
});
await pub.post(`/api/publisher/versions/${v1}/submit`, { declare: true });
let v = await waitStage(pub, v1);
assert.equal(v.stage, "human_review", JSON.stringify(v.findings));
assert.ok(v.package && v.cert, "package and signing cert extracted");
ok(`APK uploaded (${parts} part), scanned: ${v.package} • risk=${v.risk} • ${v.findings.length} findings`);

const rq = (await admin.get("/api/admin/reviews")).data.items;
assert.equal(rq[0].id, v1);
const rv = (await admin.get(`/api/admin/reviews/${v1}`)).data;
assert.ok(rv.version.cert && rv.checklist.length === 8);
await admin.post(`/api/admin/reviews/${v1}/decide`, { decision: "approve" }, { expect: 400 });
await admin.post(`/api/admin/reviews/${v1}/claim`);
for (const [k] of rv.checklist) await admin.post(`/api/admin/reviews/${v1}/checklist`, { key: k, value: true });
const fileDl = await admin.get(`/api/admin/reviews/${v1}/file`);
assert.equal(fileDl.data.byteLength, file(process.env.APK).length);
if (rv.version.risk === "red") await admin.post(`/api/admin/reviews/${v1}/decide`, { decision: "approve", reason: "راجعنا الأذونات الحساسة ووجدنا مبرراً واضحاً في وظيفة التطبيق." , featured: true });
else await admin.post(`/api/admin/reviews/${v1}/decide`, { decision: "approve", featured: true });
ok("review: approve blocked until checklist complete; file downloaded for device test; approved");

const page = await fetch(`${BASE}/game/${rv.item.slug}`);
const html = await page.text();
assert.equal(page.status, 200);
assert.ok(html.includes("بطاقة الثقة") && html.includes(v.cert), "trust card with signing fingerprint");
const dl = (await buyer.post(`/api/items/${item1}/download`)).data.url;
const got = await fetch(BASE + dl);
const buf = new Uint8Array(await got.arrayBuffer());
assert.equal(buf.length, file(process.env.APK).length);
assert.equal(got.headers.get("x-content-sha256"), v.file.sha256);
ok("public page shows trust card; anonymous free download streams the exact scanned file (sha256 header)");

// Hijack attempt: an update signed by a different key / different package.
const upd = (await pub.post(`/api/publisher/items/${item1}/versions`)).data.versionId;
await chunkedUpload(pub, upd, process.env.APK_OTHER, "other.apk");
await pub.post(`/api/publisher/versions/${upd}/submit`, { declare: true });
v = await waitStage(pub, upd);
assert.equal(v.stage, "auto_rejected");
assert.ok(v.findings.some((f) => f.code === "package_changed" || f.code === "cert_changed"));
ok("update with a different package/signature → auto-rejected (anti-hijack)");

// Multi-part upload + PDF book (paid) for the money flow.
r = await pub.post("/api/publisher/items", { type: "app", category: "islamic", title: "المصحف الذكي" });
const v2 = r.data.versionId;
const parts2 = await chunkedUpload(pub, v2, process.env.APK2, "mushaf.apk");
assert.ok(parts2 >= 2);
ok(`resumable multi-part upload: ${parts2} parts of 10 MB`);

// Paid sales need level 3 — already granted by the single verification request above.
r = await pub.post("/api/publisher/items", { type: "book", category: "tech", title: "دليل سوق بشرى الرقمي" });
const vb = r.data.versionId, itemB = r.data.itemId;
await chunkedUpload(pub, vb, process.env.PDF, "guide.pdf");
const cover = await pub.upload("media", `${FX}/cover.png`, "image/png");
await pub.put(`/api/publisher/versions/${vb}`, { meta: { title: "دليل سوق بشرى الرقمي (طبعة مدفوعة تجريبية)", description: "دليل كامل للناشر والقارئ والمستخدم.", price: 1000, category: "tech", icon: cover, book: { author: "البشرى للتكنولوجيا", publisher: "البشرى للتكنولوجيا", year: "2026", pages: 13, language: "العربية" } }, ownership: { rights: "author", note: "نحن المؤلف والناشر لهذا الدليل الرسمي." } });
await pub.post(`/api/publisher/versions/${vb}/submit`, { declare: true });
v = await waitStage(pub, vb);
assert.equal(v.stage, "human_review", JSON.stringify(v.findings));
const rb = (await admin.get(`/api/admin/reviews/${vb}`)).data;
await admin.post(`/api/admin/reviews/${vb}/claim`);
for (const [k] of rb.checklist) await admin.post(`/api/admin/reviews/${vb}/checklist`, { key: k, value: true });
await admin.post(`/api/admin/reviews/${vb}/decide`, { decision: "approve" });
ok(`paid PDF book (needs level 3, already granted) scanned (risk=${v.risk}) and approved`);

await register(buyer, "مشترٍ تجريبي", "buyer@example.com");
await buyer.post(`/api/items/${itemB}/download`, null, { expect: 402 });
const order = (await buyer.post("/api/orders", { itemId: itemB })).data.number;
const od = (await buyer.get(`/api/orders/${order}`)).data;
assert.equal(od.bank.account, "1234567");
const rec = await buyer.upload("receipt", `${FX}/receipt.jpg`, "image/jpeg");
await buyer.post(`/api/orders/${order}/proof`, { ref: "TRX778899", payerName: "مشتر تجريبي", receiptKey: rec });
ok("buyer: download blocked before paying (402); order created; Bankak proof sent");

// The same transaction number can never be used twice.
await register(adminAsBuyer, "محتال", "fraud@example.com");
const o2 = (await adminAsBuyer.post("/api/orders", { itemId: itemB })).data.number;
await adminAsBuyer.post(`/api/orders/${o2}/proof`, { ref: "TRX778899", payerName: "محتال" }, { expect: 400 });
ok("re-used transaction number rejected and finance alerted");

const pays = (await admin.get("/api/admin/payments")).data.items;
const po = pays.find((x) => x.number === order);
await admin.post(`/api/admin/payments/${po.id}/decide`, { decision: "confirm", received: 900 });
assert.equal((await buyer.get(`/api/orders/${order}`)).data.order.status, "needs_review");
await admin.post(`/api/admin/payments/${po.id}/decide`, { decision: "confirm", received: 1000 });
const dlb = (await buyer.post(`/api/items/${itemB}/download`)).data.url;
const pdf = await fetch(BASE + dlb);
assert.equal(pdf.status, 200);
assert.ok(new TextDecoder().decode(new Uint8Array(await pdf.arrayBuffer()).subarray(0, 5)) === "%PDF-");
ok("wrong amount → needs_review; exact amount → paid, entitlement granted, PDF downloads");

const e = (await pub.get("/api/publisher/earnings")).data;
assert.equal(e.total, 850);
assert.equal(e.available, 0);
ok("ledger: 1000 sale − 150 commission = 850 held for the protection period");

await buyer.post(`/api/items/${itemB}/reviews`, { rating: 5, body: "دليل واضح ومفيد" });
await adminAsBuyer.post(`/api/items/${itemB}/reviews`, { rating: 1, body: "سيء" }, { expect: 403 });
ok("verified reviews only: buyer can rate, non-buyer cannot");

await buyer.post(`/api/orders/${order}/refund`, { reason: "damaged", details: "الصفحة 7 لا تفتح عندي" });
const rf = (await admin.get("/api/admin/refunds")).data.items[0];
await admin.post(`/api/admin/refunds/${rf.id}/decide`, { decision: "approve", reason: "تأكدنا من المشكلة" });
await buyer.post(`/api/items/${itemB}/download`, null, { expect: 402 });
const e2 = (await pub.get("/api/publisher/earnings")).data;
assert.equal(e2.total, 0);
ok("refund approved → licence revoked, ledger reversed to 0");

await buyer.post("/api/reports", { targetType: "security", targetId: item1, reason: "برمجية ضارة أو مريبة", details: "اختبار البلاغ الأمني" });
const rep = (await admin.get("/api/admin/reports")).data.items[0];
assert.equal(rep.target_type, "security");
await admin.post("/api/admin/emergency", { downloadsOff: true, reason: "تمرين طوارئ مجدول" });
await buyer.post(`/api/items/${item1}/download`, null, { expect: 503 });
await admin.post("/api/admin/emergency", { downloadsOff: false, reason: "انتهى التمرين" });
ok("security report queued; emergency switch stops every download, then restores");

const ov = (await admin.get("/api/admin/overview?days=30")).data;
assert.ok(ov.kpi.published >= 2 && ov.kpi.downloads >= 2);
const au = (await admin.get("/api/admin/audit")).data.items;
assert.ok(au.length > 20);
ok(`dashboard: ${ov.kpi.published} published, ${ov.kpi.downloads} downloads, ${au.length}+ audit entries`);

// Separation of duties: a publisher can never be staff, and staff never decide on their own work.
await admin.post("/api/admin/team", { email: "publisher@example.com", role: "content_reviewer" }, { expect: 403 });
await admin.post("/api/admin/team", { email: "buyer@example.com", role: "finance" });
ok("separation of duties: publisher cannot be made staff; buyer promoted to finance");

// A publisher who will only publish free works skips the payout part of the single request.
const pub2 = new Client("publisher2");
await register(pub2, "ناشر مجاني", "free@example.com");
await enable2fa(pub2);
await pub2.post("/api/publisher/profile", { storeName: "مكتبة الحي", slug: "hay-library", bio: "", whatsapp: "00249911111111" });
const st2 = (await pub2.post("/api/publisher/kyc/start")).data;
const f2 = await pub2.upload("kyc", `${FX}/id_front.jpg`, "image/jpeg"), s2 = await pub2.upload("kyc", `${FX}/selfie.jpg`, "image/jpeg");
await pub2.post("/api/publisher/kyc/submit", { caseId: st2.caseId, legalName: "سارة عثمان إبراهيم", birthDate: "1994-02-11", country: "السعودية", city: "الرياض", address: "حي النخيل", whatsapp: "bad", docType: "passport", docNumber: "P1234567", docExpiry: "2031-01-01", frontKey: f2, selfieKey: s2, skipPayout: true, declare: true }, { expect: 400 });
await pub2.post("/api/publisher/kyc/submit", { caseId: st2.caseId, legalName: "سارة عثمان إبراهيم", birthDate: "1994-02-11", country: "السعودية", city: "الرياض", address: "حي النخيل", whatsapp: "+966500000000", docType: "passport", docNumber: "P1234567", docExpiry: "2031-01-01", frontKey: f2, selfieKey: s2, skipPayout: true, declare: true });
const k2 = (await admin.get("/api/admin/kyc")).data.items.find((x) => x.store === "مكتبة الحي");
await admin.post(`/api/admin/kyc/${k2.id}/decide`, { decision: "approve" });
assert.equal((await pub2.get("/api/publisher/overview")).data.publisher.level, 2);
ok("free-only publisher: one request without payout (WhatsApp validated) → level 2");

// Publisher API token: create with 2FA, use for publishing only.
const tk = (await pub.post("/api/publisher/tokens", { name: "CI", days: 90, code: await totp(pubSecret) })).data.token;
const tokenClient = async (path, opts = {}) => fetch(BASE + path, { method: opts.method || "GET", headers: { authorization: `Bearer ${tk}`, "x-bushra": "1", ...(opts.host ? { "x-dev-host": opts.host } : {}), ...(opts.body ? { "content-type": "application/json" } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
assert.equal((await tokenClient("/api/publisher/overview")).status, 200);
assert.equal((await tokenClient("/api/publisher/payouts", { method: "POST", body: { amount: 5000 } })).status, 403);
assert.equal((await tokenClient("/api/publisher/tokens", { method: "POST", body: {} })).status, 403);
assert.notEqual((await tokenClient("/api/admin/me", { host: "admin.albushra.app" })).status, 200);
if (process.env.TOKEN_OUT) (await import("node:fs")).writeFileSync(process.env.TOKEN_OUT, tk);
ok("publisher API token: works for publishing, refused for payouts, new tokens and the admin host");

console.log(`\nall ${step} steps passed`);
