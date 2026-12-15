// Static analysis of an APK without unpacking it to disk.
import { ZipReader } from "./zip.js";
import { parseAxml, findAll } from "./axml.js";
import { pkcs7FirstCert, certInfo } from "./der.js";
import { describePermission, DANGEROUS_COMBOS } from "./permissions.js";
import { hex } from "../lib/crypto.js";

const SIG_V2 = 0x7109871a, SIG_V3 = 0xf05368c0, SIG_V31 = 0x1b93ad61;

// Ad / analytics SDKs recognised by their package path inside dex files.
export const TRACKERS = [
  ["Google AdMob", "com/google/android/gms/ads/"],
  ["Firebase Analytics", "com/google/firebase/analytics/"],
  ["Google Analytics", "com/google/android/gms/analytics/"],
  ["Facebook SDK", "com/facebook/FacebookSdk"],
  ["Facebook Audience Network", "com/facebook/ads/"],
  ["AppsFlyer", "com/appsflyer/"],
  ["Adjust", "com/adjust/sdk/"],
  ["Branch", "io/branch/referral/"],
  ["Unity Ads", "com/unity3d/ads/"],
  ["AppLovin", "com/applovin/"],
  ["ironSource", "com/ironsource/"],
  ["Vungle / Liftoff", "com/vungle/"],
  ["Chartboost", "com/chartboost/"],
  ["OneSignal", "com/onesignal/"],
  ["Mintegral", "com/mbridge/msdk/"],
  ["Pangle (TikTok Ads)", "com/bytedance/sdk/openadsdk/"],
  ["Yandex Metrica", "com/yandex/metrica/"],
  ["Huawei Ads", "com/huawei/hms/ads/"],
  ["Sentry", "io/sentry/"],
  ["Firebase Crashlytics", "com/google/firebase/crashlytics/"],
];
const SECRET_PATTERNS = [
  ["مفتاح خاص (Private key)", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, "red"],
  ["مفتاح AWS", /AKIA[0-9A-Z]{16}/, "red"],
  ["مفتاح Stripe سري", /sk_live_[0-9a-zA-Z]{20,}/, "red"],
  ["رمز GitHub", /gh[pousr]_[0-9A-Za-z]{36}/, "red"],
  ["رمز بوت Telegram", /\b\d{8,10}:AA[0-9A-Za-z_-]{33}\b/, "yellow"],
  ["مفتاح Slack", /xox[baprs]-[0-9A-Za-z-]{10,}/, "yellow"],
  ["مفتاح OpenAI/Anthropic", /\bsk-(?:ant-)?[A-Za-z0-9_-]{32,}/, "red"],
];
const BAD_HOSTS = /(?:^|\.)(pastebin\.com|ngrok\.io|ngrok-free\.app|duckdns\.org|no-ip\.org|000webhostapp\.com|discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org)/i;

export async function analyzeApk(read, size, { maxDexBytes = 48 * 1024 * 1024 } = {}) {
  const findings = [];
  const add = (level, code, ar) => findings.push({ level, code, ar });
  const zip = await new ZipReader(read, size).open();
  const names = zip.entries.map((e) => e.name);
  const manifestEntry = zip.byName.get("AndroidManifest.xml");
  if (!manifestEntry) throw new Error("ليس ملف APK: لا يوجد AndroidManifest.xml");
  if (!names.some((n) => /^classes\d*\.dex$/.test(n))) add("yellow", "no_dex", "لا توجد ملفات dex (قد يكون تطبيقاً ويب مغلّفاً أو ملفاً ناقصاً)");

  // --- manifest
  const m = parseAxml(await zip.extract(manifestEntry, 8 * 1024 * 1024));
  const a = m.attrs || {};
  const sdk = findAll(m, "uses-sdk")[0]?.attrs || {};
  const app = findAll(m, "application")[0]?.attrs || {};
  const perms = [...new Set([...findAll(m, "uses-permission"), ...findAll(m, "uses-permission-sdk-23")].map((p) => p.attrs.name).filter(Boolean))];
  const comp = (tag) => findAll(m, tag).map((c) => ({ name: c.attrs.name, exported: c.attrs.exported, permission: c.attrs.permission, filters: findAll(c, "intent-filter").length }));
  const activities = comp("activity"), services = comp("service"), receivers = comp("receiver"), providers = comp("provider");
  // Services that ask for powerful bindings are as important as permissions.
  for (const s of services) {
    const p = String(s.permission || "");
    for (const k of ["BIND_ACCESSIBILITY_SERVICE", "BIND_NOTIFICATION_LISTENER_SERVICE", "BIND_DEVICE_ADMIN"]) if (p.endsWith(k) && !perms.includes(`android.permission.${k}`)) perms.push(`android.permission.${k}`);
  }
  for (const r of receivers) if (String(r.permission || "").endsWith("BIND_DEVICE_ADMIN") && !perms.includes("android.permission.BIND_DEVICE_ADMIN")) perms.push("android.permission.BIND_DEVICE_ADMIN");
  const permissions = perms.map(describePermission).sort((x, y) => rank(y.level) - rank(x.level));

  const manifest = {
    package: a.package || null,
    versionCode: typeof a.versionCode === "number" ? a.versionCode : Number(a.versionCode) || null,
    versionName: typeof a.versionName === "string" && !a.versionName.startsWith("@") ? a.versionName : null,
    minSdk: Number(sdk.minSdkVersion) || null,
    targetSdk: Number(sdk.targetSdkVersion) || null,
    debuggable: app.debuggable === true,
    allowBackup: app.allowBackup !== false,
    cleartext: app.usesCleartextTraffic === true,
    counts: { activities: activities.length, services: services.length, receivers: receivers.length, providers: providers.length },
    exportedNoPermission: [...activities, ...services, ...receivers, ...providers].filter((c) => c.exported === true && !c.permission && c.filters === 0).map((c) => c.name).slice(0, 20),
  };
  if (!manifest.package) add("red", "no_package", "اسم الحزمة غير موجود في الملف");
  if (manifest.debuggable) add("red", "debuggable", "نسخة تطوير (debuggable): لا تُنشر للجمهور");
  if (manifest.cleartext) add("yellow", "cleartext", "يسمح باتصال غير مشفّر (HTTP)");
  if (manifest.targetSdk && manifest.targetSdk < 28) add("yellow", "old_target", `يستهدف أندرويد قديماً (API ${manifest.targetSdk})`);
  if (manifest.minSdk && manifest.minSdk < 21) add("yellow", "old_min", `يعمل على أندرويد قديم جداً (API ${manifest.minSdk}) بلا حماية حديثة`);
  if (manifest.exportedNoPermission.length) add("yellow", "exported", `${manifest.exportedNoPermission.length} مكوّن مكشوف لتطبيقات أخرى بلا صلاحية`);
  const crit = permissions.filter((p) => p.level === "critical");
  if (crit.length) add("yellow", "critical_perms", `صلاحيات حساسة جداً: ${crit.map((p) => p.short).join("، ")}`);
  const shortSet = new Set(permissions.map((p) => p.short));
  for (const c of DANGEROUS_COMBOS) {
    if (c.all.every((alt) => alt.split("|").some((x) => shortSet.has(x)))) add("red", "combo", `تركيبة صلاحيات خطرة: ${c.why}`);
  }
  if (permissions.some((p) => p.unknown)) add("info", "unknown_perms", "صلاحيات غير مصنّفة تحتاج نظر المراجع");

  // --- signing certificate (v2/v3 signing block first, then v1)
  const signing = await readSigning(zip, read, names);
  if (!signing.certSha256) add("red", "unsigned", "التطبيق غير موقّع أو التوقيع غير مقروء");
  else if (signing.debugCert) add("red", "debug_cert", "موقّع بشهادة التطوير الافتراضية (Android Debug)");
  if (signing.schemes && !signing.schemes.includes("v2") && !signing.schemes.includes("v3")) add("yellow", "v1_only", "توقيع قديم v1 فقط (أضعف ضد التلاعب)");

  // --- dex scan: trackers, secrets, suspicious hosts
  const dexEntries = zip.entries.filter((e) => /^classes\d*\.dex$/.test(e.name));
  let budget = maxDexBytes, scannedDex = 0;
  const trackers = new Set(), secrets = [], hosts = new Set();
  let dynamicLoad = false, reflectionExec = false, rootCheck = false;
  for (const e of dexEntries) {
    if (e.uncomp > budget) break;
    budget -= e.uncomp;
    const bytes = await zip.extract(e, maxDexBytes);
    scannedDex++;
    const text = latin1(bytes);
    for (const [n, path] of TRACKERS) if (text.includes(path)) trackers.add(n);
    for (const [n, re, lvl] of SECRET_PATTERNS) if (re.test(text) && !secrets.some((s) => s.name === n)) secrets.push({ name: n, level: lvl });
    for (const mm of text.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})(?:[\/:][^\s"'\x00-\x1f]{0,60})?/gi)) {
      if (hosts.size < 400) hosts.add(mm[1].toLowerCase());
      if (BAD_HOSTS.test(mm[0])) add("yellow", "bad_host", `اتصال بخدمة يستغلها المخترقون: ${mm[1]}`);
    }
    if (text.includes("dalvik/system/DexClassLoader") || text.includes("dalvik/system/InMemoryDexClassLoader")) dynamicLoad = true;
    if (text.includes("java/lang/Runtime") && text.includes("\x02su\x00") && text.includes("\x04exec\x00")) reflectionExec = true;
    if (text.includes("/system/xbin/su") || text.includes("com.topjohnwu.magisk")) rootCheck = true;
  }
  if (dexEntries.length && scannedDex < dexEntries.length) add("info", "dex_partial", `فُحص ${scannedDex} من ${dexEntries.length} ملفات dex (حد الحجم)`);
  for (const s of secrets) add(s.level, "secret", `مفتاح سري مكشوف داخل الكود: ${s.name}`);
  if (dynamicLoad) add("yellow", "dynamic_code", "يحمّل كوداً إضافياً وقت التشغيل (DexClassLoader) — يتطلب تبريراً");
  if (reflectionExec) add("yellow", "exec_su", "ينفّذ أوامر نظام وقد يطلب صلاحيات الجذر");
  if (trackers.size) add("info", "trackers", `مكتبات إعلانات/تحليلات: ${[...trackers].join("، ")}`);

  const native = [...new Set(names.filter((n) => n.startsWith("lib/") && n.endsWith(".so")).map((n) => n.split("/")[1]))];
  const nested = names.filter((n) => /\.(apk|dex|jar)$/i.test(n) && !/^classes\d*\.dex$/.test(n));
  if (nested.length) add("yellow", "nested", `يحتوي ملفات تنفيذية مخفية داخله: ${nested.slice(0, 5).join("، ")}`);

  return {
    kind: "apk",
    manifest,
    permissions,
    signing,
    trackers: [...trackers],
    hosts: [...hosts].filter((h) => !/(^|\.)(android\.com|google\.com|googleapis\.com|w3\.org|apache\.org|xmlpull\.org|schemas\.android\.com|ns\.adobe\.com|example\.com)$/.test(h)).slice(0, 60),
    native,
    files: zip.entries.length,
    findings,
  };
}

async function readSigning(zip, read, names) {
  const out = { schemes: [] };
  // APK Signing Block sits right before the central directory.
  try {
    if (zip.cdOffset >= 32) {
      const foot = await read(zip.cdOffset - 24, 24);
      const magic = new TextDecoder().decode(foot.subarray(8));
      if (magic === "APK Sig Block 42") {
        const sz = Number(new DataView(foot.buffer, foot.byteOffset).getBigUint64(0, true));
        if (sz > 0 && sz < 16 * 1024 * 1024) {
          const block = await read(zip.cdOffset - sz - 8, sz + 8);
          const dv = new DataView(block.buffer, block.byteOffset);
          let o = 8;
          const end = block.length - 24;
          while (o + 12 <= end) {
            const len = Number(dv.getBigUint64(o, true));
            const pid = dv.getUint32(o + 8, true);
            const val = block.subarray(o + 12, o + 8 + len);
            if (pid === SIG_V2 || pid === SIG_V3 || pid === SIG_V31) {
              out.schemes.push(pid === SIG_V2 ? "v2" : pid === SIG_V3 ? "v3" : "v3.1");
              if (!out.certDer) {
                const der = firstCertFromV2(val);
                if (der) out.certDer = der;
              }
            }
            o += 8 + len;
          }
        }
      }
    }
  } catch (e) {
    out.error = String(e.message || e);
  }
  const v1 = names.find((n) => /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(n));
  if (v1) {
    out.schemes.push("v1");
    if (!out.certDer) {
      try {
        out.certDer = pkcs7FirstCert(await zip.extract(zip.byName.get(v1), 1024 * 1024));
      } catch (e) {
        out.error = String(e.message || e);
      }
    }
  }
  if (out.certDer) {
    out.certSha256 = hex(await crypto.subtle.digest("SHA-256", out.certDer)).toUpperCase().match(/../g).join(":");
    out.cert = certInfo(out.certDer);
    out.debugCert = out.cert.subject?.CN === "Android Debug";
  }
  delete out.certDer;
  return out;
}

// v2/v3 value: len-prefixed signers -> signer: len-prefixed signedData ->
// [digests (len-prefixed seq)] [certificates (len-prefixed seq of len-prefixed DER)]
function firstCertFromV2(val) {
  const dv = new DataView(val.buffer, val.byteOffset, val.byteLength);
  let o = 4; // signers sequence length
  o += 4; // first signer length
  const sdLen = dv.getUint32(o, true);
  o += 4;
  const sd = o;
  const digestsLen = dv.getUint32(sd, true);
  let c = sd + 4 + digestsLen;
  if (c + 8 > sd + sdLen) return null;
  c += 4; // certificates sequence length
  const certLen = dv.getUint32(c, true);
  return val.slice(c + 4, c + 4 + certLen);
}

const rank = (l) => ({ critical: 3, high: 2, normal: 1 })[l] || 0;
function latin1(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return s;
}
