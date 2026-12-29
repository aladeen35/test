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

// ---------------------------------------------------------------- growth & engagement features
const anon = async (path, opts = {}) => fetch(BASE + path, { redirect: "manual", ...opts });
const fan = new Client("fan");
await register(fan, "متابع تجريبي", "fan@example.com");
const pkg1 = (await pub.get(`/api/publisher/versions/${v1}`)).data.version.package;

// Smarter search: typo + missing hamza + package name, and live suggestions.
let sg = (await fan.get(`/api/suggest?q=${encodeURIComponent("العاب اثيير")}`)).data.items;
assert.ok(sg.some((x) => x.title === "ألعاب أثير وبشرى"), "typo/hamza tolerant");
sg = (await fan.get(`/api/suggest?q=${encodeURIComponent(pkg1)}`)).data.items;
assert.ok(sg.length && sg[0].title === "ألعاب أثير وبشرى", "package search");
assert.ok((await (await anon(`/search?q=${encodeURIComponent("اثيير")}`)).text()).includes("ألعاب أثير وبشرى"));
ok("search: typo- and hamza-tolerant, finds by package name, suggestions API");

// Follow + wishlist.
const pubId = (await pub.get("/api/auth/me")).data.user.id;
await fan.post(`/api/follow/${pubId}`, { on: true });
await fan.post(`/api/wishlist/${itemB}`, { on: true });
let stt = (await fan.get(`/api/me/state?item=${itemB}&store=${pubId}`)).data;
assert.ok(stt.wish && stt.follow);
assert.equal((await fan.get("/api/me/wishlist")).data.items[0].id, itemB);
assert.equal((await fan.get("/api/me/following")).data.stores[0].slug, "atheer-studio");
await pub.post(`/api/follow/${pubId}`, { on: true }, { expect: 400 });
ok("follow a store and wishlist a work (own store cannot be followed)");

// Coupons: percent off, then a free code that grants the work at once; one use per person.
await pub.post("/api/publisher/coupons", { code: "HALF50", kind: "percent", value: 50, itemId: itemB, maxUses: 10, days: 30 });
await pub.post("/api/publisher/coupons", { code: "GIFT-FREE", kind: "free", maxUses: 1, days: 7 });
const chk = (await adminAsBuyer.post("/api/coupons/check", { itemId: itemB, code: "half50" })).data;
assert.equal(chk.price, 500);
const oc = (await adminAsBuyer.post("/api/orders", { itemId: itemB, coupon: "HALF50" })).data;
const ocd = (await adminAsBuyer.get(`/api/orders/${oc.number}`)).data.order;
assert.equal(ocd.amount, 500); assert.equal(ocd.list_price, 1000);
await adminAsBuyer.post("/api/orders", { itemId: itemB, coupon: "HALF50" }, { expect: 400 }); // used once already
const fo = (await fan.post("/api/orders", { itemId: itemB, coupon: "GIFT-FREE" })).data;
assert.equal(fo.paid, true);
assert.equal((await fan.post(`/api/items/${itemB}/download`)).status, 200);
await fan.post(`/api/items/${itemB}/reviews`, { rating: 4, body: "مفيد جداً" });
await adminAsBuyer.post("/api/coupons/check", { itemId: itemB, code: "GIFT-FREE" }, { expect: 400 }); // max uses reached
ok("coupons: 50% code → order of 500 (list 1000), one use per person; free code grants the book at once");

// Bundle: two works, cheaper than their sum; confirmation grants both.
await pub.post("/api/publisher/bundles", { title: "Starter pack", price: 1200, items: [item1, itemB] }, { expect: 400 }); // not cheaper
const bnd = (await pub.post("/api/publisher/bundles", { title: "Starter pack", description: "اللعبة والدليل معاً", price: 800, items: [item1, itemB] })).data;
const bundleId = (await pub.get("/api/publisher/bundles")).data.bundles[0].id;
assert.ok((await (await anon(`/bundle/${bnd.slug}`)).text()).includes("Starter pack"));
const ob = (await pub2.post("/api/orders", { bundleId })).data.number;
await pub2.post(`/api/orders/${ob}/proof`, { ref: "TRXBUNDLE01", payerName: "سارة عثمان" });
const pob = (await admin.get("/api/admin/payments")).data.items.find((x) => x.number === ob);
assert.equal(pob.amount, 800);
await admin.post(`/api/admin/payments/${pob.id}/decide`, { decision: "confirm", received: 800 });
assert.equal((await pub2.post(`/api/items/${itemB}/download`)).status, 200);
assert.equal((await pub2.get("/api/me/library")).data.owned.length, 2);
ok("bundle (2 works, 800 instead of 1000): one Bankak transfer → both works in the library");

// Licence token for an app the user owns, verified by the developer's server.
const lic = (await pub2.get(`/api/me/license/${item1}`)).data.token;
const ver = await (await anon("/api/v1/license/verify", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: JSON.stringify({ token: lic, package: pkg1 }) })).json();
assert.equal(ver.valid, true); assert.equal(ver.package, pkg1);
const bad = await (await anon("/api/v1/license/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: lic.slice(0, -3) + "AAA" }) })).json();
assert.equal(bad.valid, false);
assert.equal((await (await anon("/.well-known/albushra-license-key.json")).json()).key.kty, "EC");
await adminAsBuyer.get(`/api/me/license/${item1}`, { expect: 402 });
ok("licence API: owner gets a signed token; public verify endpoint accepts it, rejects a forged one");

// Updates API for the Android store app.
const up = await (await anon("/api/v1/updates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apps: [{ package: pkg1, versionCode: 0, cert: v.cert }, { package: "com.unknown.app", versionCode: 1 }] }) })).json();
assert.equal(up.updates.length, 1); assert.equal(up.updates[0].package, pkg1); assert.ok(up.updates[0].sha256);
const mm = await (await anon("/api/v1/updates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apps: [{ package: pkg1, versionCode: 0, cert: "00".repeat(32) }] }) })).json();
assert.equal(mm.updates.length, 0); assert.deepEqual(mm.mismatched, [pkg1]);
ok("updates API: newer version offered with file + signer fingerprints; foreign-signed install flagged, not updated");

// Reviews: helpful votes + the publisher's reply notifies the reviewer.
const pr = (await pub.get("/api/publisher/reviews")).data.reviews[0];
await adminAsBuyer.post(`/api/reviews/${pr.id}/helpful`);
await pub.post(`/api/publisher/reviews/${pr.id}/reply`, { body: "شكراً لك! انظر www.x.com" }, { expect: 400 });
await pub.post(`/api/publisher/reviews/${pr.id}/reply`, { body: "شكراً لك، يسعدنا أن الدليل أفادك." });
const bookPage = await (await anon(`/book/${(await pub.get("/api/publisher/overview")).data.items.find((x) => x.id === itemB).slug}`)).text();
assert.ok(bookPage.includes("يسعدنا أن الدليل أفادك") && bookPage.includes("Starter pack"));
assert.ok((await fan.get("/api/me/notifications")).data.notifications.some((n) => n.kind === "review.reply"));
ok("reviews: helpful vote, publisher reply (no links) shown on the page and sent to the reviewer");

// Pre-registration: «coming soon» page, followers told, users register, launch notifies them.
r = await pub.post("/api/publisher/items", { type: "app", category: "islamic", title: "تطبيق قادم" });
const vSoon = r.data.versionId, itemSoon = r.data.itemId;
await pub.post(`/api/publisher/items/${itemSoon}/prereg`, null, { expect: 400 }); // incomplete page
await pub.put(`/api/publisher/versions/${vSoon}`, { meta: { title: "تطبيق قادم", summary: "قريباً", description: "وصف صفحة قريباً للتجربة.", icon: mediaKeys[0], shots: mediaKeys.slice(1), category: "islamic", price: 0 } });
await pub.post(`/api/publisher/items/${itemSoon}/prereg`);
const prq = (await admin.get("/api/admin/prereg")).data.items.find((x) => x.id === itemSoon);
await admin.post(`/api/admin/prereg/${prq.id}/decide`, { decision: "approve" });
assert.ok((await fan.get("/api/me/notifications")).data.notifications.some((n) => n.kind === "store.coming"));
await fan.post(`/api/prereg/${itemSoon}`, { on: true });
assert.ok([404, 410].includes((await fan.post(`/api/items/${itemSoon}/download`, null, { expect: null })).status));
assert.ok((await (await anon("/")).text()).includes("تطبيق قادم"));
await chunkedUpload(pub, vSoon, process.env.APK2, "soon.apk");
await pub.put(`/api/publisher/versions/${vSoon}`, { releaseNotes: "أول إصدار", ownership: { note: "أنا مطوّر التطبيق، والكود في مستودعي الخاص منذ 2025، ومفتاح التوقيع عندي." } });
await pub.post(`/api/publisher/versions/${vSoon}/submit`, { declare: true });
await waitStage(pub, vSoon);
assert.equal((await admin.get("/api/admin/items")).data.items.find((x) => x.id === itemSoon).status, "coming_soon");
const rs = (await admin.get(`/api/admin/reviews/${vSoon}`)).data;
await admin.post(`/api/admin/reviews/${vSoon}/claim`);
for (const [k] of rs.checklist) await admin.post(`/api/admin/reviews/${vSoon}/checklist`, { key: k, value: true });
await admin.post(`/api/admin/reviews/${vSoon}/decide`, { decision: "approve", reason: "راجعنا الأذونات الحساسة ووجدنا مبرراً واضحاً في وظيفة التطبيق." });
assert.ok((await fan.get("/api/me/notifications")).data.notifications.some((n) => n.kind === "prereg.launch"));
ok("pre-registration: «coming soon» page approved, followers told, no download before review, registrants notified at launch");

// Editorial collection on the home page.
await admin.post("/api/admin/collections", { title: "اختيارات الأسبوع", subtitle: "مختارة بعناية", slug: "week-picks", status: "published", onHome: true, items: [item1, itemB] });
assert.ok((await (await anon("/")).text()).includes("اختيارات الأسبوع"));
assert.equal((await anon("/collection/week-picks")).status, 200);
ok("editorial collection: on the home page with its own page");

// Sponsored placement: requested, approved by finance, labelled «إعلان», clicks counted.
const promo = (await pub.post("/api/publisher/promotions", { itemId: item1, slot: "banner", days: 3, paymentRef: "TRXPROMO1" })).data;
assert.equal(promo.price, 6000);
const pq = (await admin.get("/api/admin/promotions")).data.items[0];
await admin.post(`/api/admin/promotions/${pq.id}/decide`, { decision: "approve" });
const home2 = await (await anon("/")).text();
assert.ok(home2.includes("إعلان") && home2.includes(`/go/p/${pq.id}`));
assert.equal((await anon(`/go/p/${pq.id}`)).status, 302);
const pq2 = (await pub.get("/api/publisher/promotions")).data.promotions[0];
assert.ok(pq2.impressions >= 1 && pq2.clicks === 1);
ok("sponsored banner: approved after payment, shown with «إعلان», impressions and clicks counted");

// Wishlist price drop: a new version at a lower price notifies people who wished for it.
await adminAsBuyer.post(`/api/wishlist/${itemB}`, { on: true });
const vb2 = (await pub.post(`/api/publisher/items/${itemB}/versions`)).data.versionId;
await chunkedUpload(pub, vb2, process.env.PDF, "guide.pdf");
await pub.put(`/api/publisher/versions/${vb2}`, { meta: { price: 600 } });
await pub.post(`/api/publisher/versions/${vb2}/submit`, { declare: true });
await waitStage(pub, vb2);
const rb2 = (await admin.get(`/api/admin/reviews/${vb2}`)).data;
await admin.post(`/api/admin/reviews/${vb2}/claim`);
for (const [k] of rb2.checklist) await admin.post(`/api/admin/reviews/${vb2}/checklist`, { key: k, value: true });
await admin.post(`/api/admin/reviews/${vb2}/decide`, { decision: "approve" });
assert.ok((await adminAsBuyer.get("/api/me/notifications")).data.notifications.some((n) => n.kind === "wish.price"));
ok("wishlist: price drop from 1000 to 600 notifies whoever wished for it");

// ---------------------------------------------------------------- book reader, receipt OCR, Android app APIs
const { PDFDocument } = await import("pdf-lib");
const rdA = await (await anon(`/api/items/${itemB}/read`, { method: "POST", headers: { "content-type": "application/json", "x-bushra": "1" }, body: "{}" })).json();
assert.equal(rdA.mode, "sample");
const sampleBytes = new Uint8Array(await (await anon(rdA.url)).arrayBuffer());
const fullPages = (await PDFDocument.load(file(process.env.PDF), { ignoreEncryption: true })).getPageCount();
const samplePdf = await PDFDocument.load(sampleBytes, { ignoreEncryption: true });
assert.ok(samplePdf.getPageCount() < fullPages && samplePdf.getPageCount() === rdA.samplePages, `sample ${samplePdf.getPageCount()} of ${fullPages}`);
const rdF = (await fan.post(`/api/items/${itemB}/read`)).data;
assert.equal(rdF.mode, "full"); assert.ok(rdF.watermark.includes("fa•••@example.com"));
const part = await anon(rdF.url, { headers: { range: "bytes=0-4" } });
assert.equal(part.status, 206); assert.equal(new TextDecoder().decode(new Uint8Array(await part.arrayBuffer())), "%PDF-");
assert.equal((await anon(rdF.url.replace(/.$/, "x"))).status, 410);
assert.equal((await anon(`/read/${(await pub.get("/api/publisher/overview")).data.items.find((x) => x.id === itemB).slug}`)).status, 200);
ok(`book reader: anonymous reader gets a ${samplePdf.getPageCount()}-page sample cut on the server (of ${fullPages}); the buyer streams the full book with a personal watermark`);

const oOcr = (await adminAsBuyer.get("/api/me/orders")).data.orders.find((x) => x.status === "awaiting_payment" && x.amount === 500);
await adminAsBuyer.post(`/api/orders/${oOcr.number}/proof`, { ref: "TRX55667788", payerName: "محتال" });
const pOcr = (await admin.get("/api/admin/payments")).data.items.find((x) => x.number === oOcr.number);
let ocr = (await admin.post(`/api/admin/payments/${pOcr.id}/ocr`, { refs: ["٥٥٦٦٧٧٨٨"], amounts: [500, 12], confidence: 81 })).data.ocr;
assert.ok(ocr.refMatch && ocr.amountMatch && !ocr.dup);
ocr = (await admin.post(`/api/admin/payments/${pOcr.id}/ocr`, { refs: ["778899"], amounts: [5000] })).data.ocr;
assert.ok(!ocr.refMatch && !ocr.amountMatch && ocr.dup);
assert.ok((await admin.get("/api/admin/payments")).data.items.find((x) => x.id === pOcr.id).ocr.dup);
ok("receipt OCR: Arabic digits read and matched to the order; a reference already used in another order is flagged");

const pk = await (await anon("/api/v1/packages")).json();
assert.ok(pk.packages.includes(pkg1));
const up2 = await (await anon("/api/v1/updates", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apps: [{ package: pkg1, versionCode: 999999, cert: v.cert }] }) })).json();
assert.equal(up2.updates.length, 0); assert.equal(up2.apps[0].package, pkg1);
assert.equal((await anon("/android")).status, 200);
const gp = await (await anon(`/game/${rv.item.slug}`)).text();
assert.ok(gp.includes(`data-pkg="${pkg1}"`) && gp.includes("data-cert="));
ok("Android app APIs: catalogue packages, up-to-date check with app info, install data on app pages, /android page");

// ---------------------------------------------------------------- wallet, gifts, statements
const tp = (await fan.post("/api/wallet/topups", { amount: 5000 })).data.number;
await fan.post(`/api/wallet/topups/${tp}/proof`, { ref: "TRXWALLET01", payerName: "متابع تجريبي" });
await fan.post(`/api/wallet/topups/${tp}/proof`, { ref: "TRXWALLET01", payerName: "متابع تجريبي" }, { expect: 400 });
const tq = (await admin.get("/api/admin/topups")).data.items.find((x) => x.number === tp);
await admin.post(`/api/admin/topups/${tq.id}/decide`, { decision: "confirm", received: 5000 });
assert.equal((await fan.get("/api/me/wallet")).data.balance, 5000);
const wo = (await fan.post("/api/orders", { bundleId, useWallet: true })).data;
assert.equal(wo.paid, true);
assert.equal((await fan.get("/api/me/wallet")).data.balance, 4200);
assert.equal((await fan.get(`/api/orders/${wo.number}`)).data.order.method, "wallet");
await fan.post(`/api/orders/${wo.number}/refund`, { reason: "other", details: "اشتريتها بالخطأ وأريد إرجاعها" });
const wrf = (await admin.get("/api/admin/refunds")).data.items.find((x) => x.number === wo.number);
await admin.post(`/api/admin/refunds/${wrf.id}/decide`, { decision: "approve", reason: "طلب خلال المدة" });
assert.equal((await fan.get("/api/me/wallet")).data.balance, 5000);
assert.equal((await fan.post(`/api/items/${itemB}/download`)).status, 200); // owned before the bundle: kept after its refund
ok("wallet: Bankak top-up confirmed (reference single-use), bundle bought instantly from the wallet, refund returned to the wallet at once");

const friend = new Client("friend");
await register(friend, "صديق تجريبي", "friend@example.com");
const go1 = (await fan.post("/api/orders", { itemId: itemB, gift: true, giftMessage: "كل عام وأنت بخير", useWallet: true })).data;
assert.ok(go1.paid && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(go1.giftCode));
await fan.post(`/api/gifts/${go1.giftCode}/claim`, null, { expect: 400 });
const gview = (await friend.get(`/api/gifts/${go1.giftCode.toLowerCase().replace(/-/g, "")}`)).data.gift;
assert.equal(gview.message, "كل عام وأنت بخير"); assert.equal(gview.from, "متابع تجريبي");
await friend.post(`/api/items/${itemB}/download`, null, { expect: 402 });
await friend.post(`/api/gifts/${go1.giftCode}/claim`);
assert.equal((await friend.post(`/api/items/${itemB}/download`)).status, 200);
await friend.post(`/api/gifts/${go1.giftCode}/claim`, null, { expect: 400 });
assert.equal((await anon(`/gift/${go1.giftCode}`)).status, 200);
const gc = (await fan.post("/api/wallet/topups", { amount: 1500, gift: true, message: "هدية صغيرة" })).data.number;
await fan.post(`/api/wallet/topups/${gc}/proof`, { ref: "TRXGIFTCARD1", payerName: "متابع تجريبي" });
const gcq = (await admin.get("/api/admin/topups")).data.items.find((x) => x.number === gc);
const card = (await admin.post(`/api/admin/topups/${gcq.id}/decide`, { decision: "confirm", received: 1500 })).data.code;
await friend.post(`/api/gifts/${card}/claim`);
assert.equal((await friend.get("/api/me/wallet")).data.balance, 1500);
ok("gifts: a book bought as a gift (link + message, claimed once by someone else) and a 1,500 SDG gift card credited to the recipient's wallet");

const inv = await (await fetch(`${BASE}/account/orders/${go1.number}/invoice`, { headers: { cookie: fan.jar } })).text();
assert.ok(inv.includes(go1.number) && inv.includes("رصيد المحفظة"));
const stmtHtml = await (await fetch(`${BASE}/publisher/statement?month=${new Date().toISOString().slice(0, 7)}`, { headers: { cookie: pub.jar } })).text();
assert.ok(stmtHtml.includes("كشف حساب شهري") && stmtHtml.includes("عمولة المنصة"));
await pub.post("/api/publisher/auto-payout", { on: true });
assert.equal((await pub.get("/api/publisher/overview")).data.publisher.auto_payout, 1);
ok("printable invoice for the buyer, monthly statement for the publisher, automatic monthly payouts turned on");

// ---------------------------------------------------------------- kids mode, lists, analytics, SEO
await friend.post("/api/me/kids", { on: true, age: "4+", newPin: "12" }, { expect: 400 });
await friend.post("/api/me/kids", { on: true, age: "4+", newPin: "2468" });
assert.equal((await friend.get("/api/auth/me")).data.user.kids_age, "4+");
await friend.post("/api/orders", { bundleId }, { expect: 403 });
await friend.post("/api/orders", { bundleId, parentPin: "0000" }, { expect: 403 });
await friend.post("/api/orders", { bundleId, parentPin: "2468" });
await friend.post("/api/wallet/topups", { amount: 1000 }, { expect: 403 });
assert.ok((await (await fetch(BASE + "/", { headers: { cookie: friend.jar } })).text()).includes("وضع الأطفال مفعّل"));
await friend.post("/api/me/kids", { on: false }, { expect: 403 });
await friend.post("/api/me/kids", { on: false, pin: "2468" });
ok("kids mode: parent PIN required to buy, top-up blocked, banner shown, turning it off needs the PIN");

const lst = (await fan.post("/api/lists", { title: "كتب أحبها", description: "مختارات شخصية", itemId: itemB })).data;
await fan.post(`/api/lists/${lst.id}/items`, { itemId: item1, on: true });
const lpage = await (await anon(lst.url)).text();
assert.ok(lpage.includes("كتب أحبها") && lpage.includes("ألعاب أثير وبشرى"));
await fan.post(`/api/lists/${lst.id}`, { public: false });
assert.equal((await anon(lst.url)).status, 404);
assert.ok((await fan.get(`/api/me/lists?item=${item1}`)).data.lists[0].has);
await fan.post("/api/lists", { title: "انظر www.spam.com" }, { expect: 400 });
ok("personal lists: public page with share button, private lists hidden, links refused");

const st30 = (await pub.get("/api/publisher/stats?days=30")).data;
assert.ok(st30.totals.views >= 1 && st30.items.some((x) => x.id === itemB && x.views >= 1));
assert.equal(st30.series.length >= 30, true);
const ip = await (await anon(`/game/${rv.item.slug}`)).text();
assert.ok(ip.includes('hreflang="en"') && ip.includes("BreadcrumbList") && ip.includes("og:image:alt"));
const sm = await (await anon("/sitemap.xml")).text();
assert.ok(sm.includes("/collection/week-picks") && sm.includes("/android"));
ok("publisher analytics (views, downloads, sales, countries, conversion) and SEO (hreflang, breadcrumbs, Open Graph, richer sitemap)");

// ---------------------------------------------------------------- trust
const sr = await (await anon("/api/v1/security-report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apps: [{ package: pkg1, versionCode: 1, cert: "00".repeat(32) }] }) })).json();
assert.equal(sr.issues[0].code, "foreign");
const sr2 = await (await anon("/api/v1/security-report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apps: [{ package: pkg1, versionCode: 0, cert: v.cert }] }) })).json();
assert.equal(sr2.issues[0].code, "outdated");
ok("security report: foreign-signed install flagged red, outdated install yellow");

const sigA = Array.from({ length: 128 }, (_, i) => (i * 2654435761) >>> 0);
await admin.post(`/api/admin/reviews/${vb2}/print`, { sig: sigA, words: 4200 });
const pb2 = (await pub2.post("/api/publisher/items", { type: "book", category: "tech", title: "نسخة منسوخة" })).data;
const near = sigA.map((x, i) => (i % 10 === 0 ? x + 1 : x));
const pr2 = (await admin.post(`/api/admin/reviews/${pb2.versionId}/print`, { sig: near, words: 4100 })).data;
assert.ok(pr2.matches[0].similarity >= 85 && !pr2.matches[0].samePublisher, JSON.stringify(pr2.matches));
ok(`plagiarism check: a book ${pr2.matches[0].similarity}% similar to another publisher's book is flagged for the reviewer`);

const fr = (await admin.get("/api/admin/fraud")).data;
const fraudster = fr.people.find((x) => x.email === "fraud@example.com");
assert.ok(fraudster && fraudster.score >= 40, JSON.stringify(fr.people.map((x) => [x.email, x.score])));
ok(`fraud signals: the account behind a reused receipt scores ${fraudster.score} (${fraudster.level})`);

// ---------------------------------------------------------------- audiobook
const ab = (await pub.post("/api/publisher/items", { type: "book", category: "tech", title: "كتاب صوتي تجريبي" })).data;
await chunkedUpload(pub, ab.versionId, `${FX}/talk.mp3`, "talk.mp3");
await pub.put(`/api/publisher/versions/${ab.versionId}`, { meta: { title: "كتاب صوتي تجريبي", description: "كتاب صوتي للتجربة.", price: 700, category: "tech", icon: mediaKeys[0], book: { author: "البشرى للتكنولوجيا" } }, releaseNotes: "أول إصدار", ownership: { rights: "author", note: "أنا صاحب التسجيل الصوتي وأملك حقوقه كاملة منذ 2026." } });
await pub.post(`/api/publisher/versions/${ab.versionId}/submit`, { declare: true });
const va = await waitStage(pub, ab.versionId);
assert.equal(va.stage, "human_review", JSON.stringify(va.findings));
const ra = (await admin.get(`/api/admin/reviews/${ab.versionId}`)).data;
await admin.post(`/api/admin/reviews/${ab.versionId}/claim`);
for (const [k] of ra.checklist) await admin.post(`/api/admin/reviews/${ab.versionId}/checklist`, { key: k, value: true });
await admin.post(`/api/admin/reviews/${ab.versionId}/decide`, { decision: "approve" });
const abSlug = (await pub.get("/api/publisher/overview")).data.items.find((x) => x.id === ab.itemId).slug;
assert.ok((await (await anon(`/book/${abSlug}`)).text()).includes("استمع لعيّنة مجانية"));
assert.ok((await (await anon(`/read/${abSlug}`)).text()).includes("data-listen"));
const sa = await (await anon(`/api/items/${ab.itemId}/read`, { method: "POST", headers: { "content-type": "application/json", "x-bushra": "1" }, body: "{}" })).json();
assert.equal(sa.mode, "sample"); assert.equal(sa.audio, true);
const sbytes = (await (await anon(sa.url)).arrayBuffer()).byteLength;
const tooFar = await anon(sa.url, { headers: { range: "bytes=900000-" } });
assert.ok(sbytes < file(`${FX}/talk.mp3`).length * 0.2 && sbytes > 1000, `sample ${sbytes}`);
assert.equal(tooFar.headers.get("content-range").split("/")[1], String(sbytes));
ok(`audiobook: MP3 scanned (${va.findings.find((f) => f.code === "audio_ok") ? "valid frames, duration read" : "?"}), approved, listen page with a ${Math.round(sbytes / 1024)} KB sample that never streams past the cut`);

// ---------------------------------------------------------------- Google Play pages (house store only)
await admin.put("/api/admin/settings", { house_store: "atheer-studio" });
const pmk = await pub.upload("media", `${FX}/icon.png`, "image/png");
const extBody = { package: "app.albushra.rihla", slug: "rihla", type: "game", category: "puzzle", title: "لعبة الرحلة: الأحاجي السودانية", summary: "أحاجٍ سودانية", description: "لعبة أحاجٍ وألغاز بطابع سوداني للعائلة.", icon: pmk, shots: [], mode: "testing", group: "https://groups.google.com/g/albushratc" };
await pub2.post("/api/publisher/external", { ...extBody, package: "com.example.other" }, { expect: 403 });
await pub.post("/api/publisher/external", { ...extBody, group: "https://evil.example/join" }, { expect: 400 });
const ext = (await pub.post("/api/publisher/external", extBody)).data;
assert.equal(ext.kind, "created");
const extPage = await (await anon(`/game/${ext.slug}`)).text();
assert.ok(extPage.includes("data-joinplay") && !extPage.includes("data-get") && !extPage.includes("بطاقة الثقة"));
const gi = extPage.indexOf("https://groups.google.com/g/albushratc"), ti = extPage.indexOf("https://play.google.com/apps/testing/app.albushra.rihla"), si = extPage.indexOf("https://play.google.com/store/apps/details?id=app.albushra.rihla");
assert.ok(gi > 0 && gi < ti && ti < si, "group → testing → store, in order");
assert.ok((await (await anon("/games")).text()).includes("لعبة الرحلة"));
assert.equal((await anon(`/api/items/${ext.id}/download`, { method: "POST", headers: { "x-bushra": "1" } })).status, 404);
assert.ok(!(await (await anon("/api/v1/packages")).json()).packages.includes("app.albushra.rihla"));
assert.equal((await pub.post("/api/publisher/external", { ...extBody, summary: "أحاجٍ وألغاز سودانية" })).data.kind, "updated");
const lk = (await pub.post("/api/publisher/external", { package: pkg1, mode: "testing", group: "https://groups.google.com/g/albushratc" })).data;
assert.equal(lk.kind, "links_added");
const apkPage = await (await anon(`/game/${rv.item.slug}`)).text();
assert.ok(apkPage.includes("data-get") && apkPage.includes("متاح أيضاً على Google Play") && apkPage.includes(`apps/testing/${pkg1}`));
ok("Google Play pages: house store only, Google links only; links-only game page (join steps in order, no download button, not in the updates API) and Play links added to an APK page");

if (process.env.SECRETS_OUT) (await import("node:fs")).writeFileSync(process.env.SECRETS_OUT, JSON.stringify({ admin: adminSecret, pub: pubSecret }));
console.log(`\nall ${step} steps passed`);
