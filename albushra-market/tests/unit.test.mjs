import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto, createECDH, createHash } from "node:crypto";
import ece from "http_ece";
import { encrypt } from "../src/lib/push.js";
import { totp, verifyTotp, base32, unbase32, hashPassword, verifyPassword, sign, unsign, b64url } from "../src/lib/crypto.js";
import { normalizeAr } from "../src/lib/db.js";
import { analyzePdf } from "../src/scan/pdf.js";
import { parseAxml, findAll } from "../src/scan/axml.js";
import { describePermission } from "../src/scan/permissions.js";
import { md } from "../src/market/pages.js";

test("web push payload decrypts with the reference http_ece implementation (RFC 8291)", async () => {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = webcrypto.getRandomValues(new Uint8Array(16));
  const msg = JSON.stringify({ title: "📦 عمل جديد للمراجعة", body: "اختبار" });
  const body = await encrypt(msg, b64url(ua.getPublicKey()), b64url(auth));
  const plain = ece.decrypt(Buffer.from(body), { version: "aes128gcm", privateKey: ua, authSecret: Buffer.from(auth) });
  assert.equal(plain.toString("utf8"), msg);
});

test("TOTP matches RFC 6238 SHA-1 test vector", async () => {
  const secret = base32(new TextEncoder().encode("12345678901234567890"));
  assert.equal(await totp(secret, 59000), "287082");
  assert.equal(await totp(secret, 1111111109000), "081804");
  assert.ok(await verifyTotp(secret, "081804", 1111111109000 + 25000));
  assert.ok(!(await verifyTotp(secret, "000000", 1111111109000)));
  assert.deepEqual([...unbase32(secret)], [...new TextEncoder().encode("12345678901234567890")]);
});

test("password hashing and signed tokens", async () => {
  const h = await hashPassword("Strong-pass-2026!");
  assert.ok(await verifyPassword("Strong-pass-2026!", h));
  assert.ok(!(await verifyPassword("wrong", h)));
  const t = await sign("k", { v: 1, exp: Date.now() + 1000 });
  assert.deepEqual((await unsign("k", t)).v, 1);
  assert.equal(await unsign("other", t), null);
  assert.equal(await unsign("k", await sign("k", { exp: Date.now() - 1 })), null);
});

test("arabic search normalization", () => {
  assert.equal(normalizeAr("أَلْعابُ إسلاميّة"), normalizeAr("العاب اسلاميه"));
  assert.equal(normalizeAr("مُصحف  القرآن"), "مصحف القران");
});

const stream = (s) => new Blob([s]).stream();
test("pdf scanner flags javascript + autorun and accepts clean books", async () => {
  const bad = await analyzePdf(stream("%PDF-1.7\n1 0 obj<</Type/Catalog/OpenAction 2 0 R>>endobj 2 0 obj<</S/JavaScript/JS(app.alert(1))>>endobj\n%%EOF"), 100);
  assert.ok(bad.findings.some((f) => f.code === "autorun" && f.level === "red"));
  const clean = await analyzePdf(stream("%PDF-1.4\n1 0 obj<</Type/Page>>endobj 2 0 obj<</Type/Page>>endobj 3 0 obj<</Type/Pages>>endobj\n%%EOF\n"), 100);
  assert.equal(clean.pages, 2);
  assert.ok(!clean.findings.some((f) => f.level === "red" || f.level === "yellow"));
  const fake = await analyzePdf(stream("PK\x03\x04 not a pdf"), 10);
  assert.ok(fake.findings.some((f) => f.code === "not_pdf"));
});

// Minimal binary-XML writer to test the manifest parser without a real APK.
function axml(strings, els) {
  const enc = (s) => { const u = []; for (const ch of s) { const c = ch.charCodeAt(0); u.push(c & 255, c >> 8); } return u; };
  const offs = [], data = [];
  for (const s of strings) { offs.push(data.length); data.push(s.length & 255, s.length >> 8, ...enc(s), 0, 0); }
  while (data.length % 4) data.push(0);
  const sp = new DataView(new ArrayBuffer(28 + offs.length * 4 + data.length));
  sp.setUint16(0, 1, true); sp.setUint16(2, 28, true); sp.setUint32(4, sp.byteLength, true); sp.setUint32(8, strings.length, true); sp.setUint32(20, 28 + offs.length * 4, true);
  offs.forEach((o, i) => sp.setUint32(28 + i * 4, o, true));
  new Uint8Array(sp.buffer).set(data, 28 + offs.length * 4);
  const chunks = [new Uint8Array(sp.buffer)];
  for (const [tag, attrs, close] of els) {
    if (close) { const c = new DataView(new ArrayBuffer(24)); c.setUint16(0, 0x103, true); c.setUint16(2, 16, true); c.setUint32(4, 24, true); chunks.push(new Uint8Array(c.buffer)); continue; }
    const c = new DataView(new ArrayBuffer(36 + attrs.length * 20));
    c.setUint16(0, 0x102, true); c.setUint16(2, 16, true); c.setUint32(4, c.byteLength, true); c.setUint32(16, 0xffffffff, true);
    c.setUint32(20, strings.indexOf(tag), true); c.setUint16(24, 20, true); c.setUint16(26, 20, true); c.setUint16(28, attrs.length, true);
    attrs.forEach(([k, v], i) => { const a = 36 + i * 20; c.setUint32(a, 0xffffffff, true); c.setUint32(a + 4, strings.indexOf(k), true);
      if (typeof v === "string") { c.setUint32(a + 8, strings.indexOf(v), true); c.setUint8(a + 15, 3); c.setUint32(a + 16, strings.indexOf(v), true); }
      else { c.setUint32(a + 8, 0xffffffff, true); c.setUint8(a + 15, typeof v === "boolean" ? 0x12 : 0x10); c.setUint32(a + 16, typeof v === "boolean" ? (v ? 0xffffffff : 0) : v, true); } });
    chunks.push(new Uint8Array(c.buffer));
  }
  const total = 8 + chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total); const dv = new DataView(out.buffer); dv.setUint16(0, 3, true); dv.setUint16(2, 8, true); dv.setUint32(4, total, true);
  let o = 8; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

test("binary manifest parser reads package, version and permissions", () => {
  const S = ["manifest", "package", "versionCode", "versionName", "com.example.app", "1.2", "uses-permission", "name", "android.permission.READ_SMS", "android.permission.INTERNET", "application", "debuggable"];
  const buf = axml(S, [["manifest", [["package", "com.example.app"], ["versionCode", 12], ["versionName", "1.2"]]], ["uses-permission", [["name", "android.permission.READ_SMS"]]], [null, null, true], ["uses-permission", [["name", "android.permission.INTERNET"]]], [null, null, true], ["application", [["debuggable", true]]], [null, null, true], [null, null, true]]);
  const m = parseAxml(buf);
  assert.equal(m.attrs.package, "com.example.app");
  assert.equal(m.attrs.versionCode, 12);
  assert.equal(findAll(m, "uses-permission").length, 2);
  assert.equal(findAll(m, "application")[0].attrs.debuggable, true);
  assert.equal(describePermission("android.permission.READ_SMS").level, "critical");
});

test("markdown renderer escapes html", () => {
  const h = md("## عنوان\n\n<script>x</script> **غامق** [رابط](/help)");
  assert.ok(!h.includes("<script>") && h.includes("<b>غامق</b>") && h.includes('href="/help"'));
  assert.ok(!md("[x](javascript:alert(1))").includes("href"));
});

test("i18n: dictionary, numbers, quotes, months, bullets and server HTML", async () => {
  const { makeTranslator, translateHtml } = await import("../public/assets/i18n/engine.js");
  const EN = (await import("../public/assets/i18n/en.js")).default;
  const t = makeTranslator(EN);
  assert.equal(t("تنزيل مجاني"), "Free download");
  assert.equal(t("▲ ١٢٪ عن الـ٣٠ يوماً السابقة"), "▲ 12% vs the previous 30 days");
  assert.equal(t("١٥ ديسمبر ٢٠٢٦"), "15 Dec 2026");
  assert.equal(t("نتائج «العاب»"), "Results for “العاب”");
  assert.equal(t("استوديو النيل • لعبة • ٣٫٤ م.ب • مجاني"), "استوديو النيل • Game • 3.4 MB • Free");
  assert.equal(t("وُثّقت هويتك في 16 Dec 2026. شارة «ناشر موثّق» ظاهرة في متجرك."), "Your identity was verified on 16 Dec 2026. The “verified publisher” badge shows on your store.");
  assert.equal(t("اسم تطبيق لا يعرفه القاموس"), "اسم تطبيق لا يعرفه القاموس");
  const html = translateHtml('<html lang="ar" dir="rtl"><b>١٥</b> <a title="بحث">بحث</a><script>var x="بحث"</script></html>', t);
  assert.equal(html, '<html lang="en" dir="ltr"><b>15</b> <a title="Search">Search</a><script>var x="بحث"</script></html>');
});
