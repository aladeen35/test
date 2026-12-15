// LOCAL PREVIEW ONLY: fills the local D1 with demo publishers, items, sales and
// queue entries so the dashboard has something to show. Never run against prod.
//   node scripts/demo-data.mjs <icons dir>   (after tests/e2e.mjs)
import { execFileSync } from "node:child_process";
import { writeFileSync, readdirSync } from "node:fs";
const dir = process.argv[2];
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const now = Date.now(), DAY = 86400e3;
let seed = 42; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sql = [];
const pubs = [["upub1", "البشرى التقنية", "albushra-tech"], ["upub2", "استوديو النيل", "nile-studio"], ["upub3", "دار المعرفة", "dar-almarifa"]];
for (const [id, name, slug] of pubs) {
  sql.push(`INSERT OR IGNORE INTO users (id,email,name,password_hash,role,email_verified,totp_enabled,created_at) VALUES (${q(id)},${q(slug + "@demo.local")},${q(name)},'x','publisher',1,1,${now - 80 * DAY});`);
  sql.push(`INSERT OR IGNORE INTO publishers (user_id,store_name,slug,bio,level,status,verified_at,legal_name,country,created_at) VALUES (${q(id)},${q(name)},${q(slug)},'ناشر تجريبي للمعاينة',3,'verified',${now - 70 * DAY},'اسم تجريبي','السودان',${now - 80 * DAY});`);
}
const items = [["app", "quran-tafsir", "تفسير ميسّر", "islamic", 0], ["app", "azkar", "أذكار المسلم", "islamic", 0], ["app", "sudan-dict", "قاموس العامية السودانية", "education", 1500], ["app", "bus-khartoum", "مواصلات الخرطوم", "maps", 0], ["app", "bankak-calc", "حاسبة التحويلات", "finance", 500],
  ["game", "camel-race", "سباق الهجن", "racing", 0], ["game", "huroof", "لعبة الحروف", "words", 0], ["game", "nile-quest", "مغامرة النيل", "adventure", 2500], ["game", "puzzle-souq", "ألغاز السوق", "puzzle", 0],
  ["book", "sudan-history", "تاريخ السودان الحديث", "sudan-history", 3900], ["book", "kids-colors", "لوّن مع جنان", "kids-books", 1200], ["book", "poems", "ديوان النيل", "poetry", 0], ["book", "fiqh-easy", "فقه العبادات الميسّر", "fiqh", 2000]];
const perms = JSON.stringify([{ name: "android.permission.INTERNET", short: "INTERNET", level: "normal", ar: "الاتصال بالإنترنت" }, { name: "android.permission.POST_NOTIFICATIONS", short: "POST_NOTIFICATIONS", level: "normal", ar: "إرسال إشعارات" }]);
const scan = (risk) => JSON.stringify({ kind: "apk", findings: risk === "red" ? [{ level: "red", code: "combo", ar: "تركيبة صلاحيات خطرة: قراءة الرسائل + التحكم بالشاشة" }, { level: "yellow", code: "critical_perms", ar: "صلاحيات حساسة جداً: READ_SMS، BIND_ACCESSIBILITY_SERVICE" }] : risk === "yellow" ? [{ level: "yellow", code: "cleartext", ar: "يسمح باتصال غير مشفّر (HTTP)" }, { level: "info", code: "trackers", ar: "مكتبات إعلانات/تحليلات: Firebase Analytics" }] : [], trackers: risk === "yellow" ? ["Firebase Analytics"] : [], signing: { schemes: ["v2", "v3"], certSha256: "AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89" } });
items.forEach(([type, slug, title, cat, price], i) => {
  const pub = pubs[i % 3][0], id = `idemo${i}`, vid = `vdemo${i}`, key = `media/${pub}/${slug}.png`;
  execFileSync("npx", ["wrangler", "r2", "object", "put", `albushra-market-files/${key}`, "--local", "--file", `${dir}/${slug}.png`, "--content-type", "image/png"], { stdio: "ignore" });
  const pubAt = now - (5 + Math.floor(rnd() * 50)) * DAY, risk = rnd() > 0.8 ? "yellow" : "green";
  sql.push(`INSERT OR IGNORE INTO items (id,publisher_id,type,slug,title,category,summary,description,price,status,featured,downloads,rating_sum,rating_count,icon_key,current_version_id,search_text,created_at,updated_at,published_at,package_name,cert_sha256) VALUES (${q(id)},${q(pub)},${q(type)},${q(slug)},${q(title)},${q(cat)},'عمل تجريبي للمعاينة','وصف تجريبي لمعاينة شكل السوق.',${price},'published',${i % 4 === 0 ? 1 : 0},0,${Math.floor(rnd() * 40 + 20)},${Math.floor(rnd() * 8 + 5)},${q(key)},${q(vid)},${q(title)},${pubAt},${pubAt},${pubAt},${type === "book" ? "NULL" : q("sd.demo." + slug.replace(/-/g, "_"))},NULL);`);
  sql.push(`INSERT OR IGNORE INTO versions (id,item_id,seq,version_name,version_code,size,sha256,permissions_json,scan_json,risk,stage,submitted_at,scanned_at,decided_at,published_at,created_at,meta_json) VALUES (${q(vid)},${q(id)},1,'1.0.${i}',${10 + i},${Math.floor(rnd() * 40e6 + 3e6)},'demo',${q(type === "book" ? "[]" : perms)},${q(type === "book" ? JSON.stringify({ kind: "pdf", findings: [] }) : scan(risk))},${q(risk)},'approved',${pubAt - 2 * DAY},${pubAt - 2 * DAY},${pubAt - Math.floor(rnd() * 60 + 6) * 3600e3},${pubAt},${pubAt - 3 * DAY},'{}');`);
  // downloads spread over the last 30 days
  const n = Math.floor(rnd() * 70 + 15);
  for (let k = 0; k < n; k++) { const t = now - Math.floor(rnd() ** 1.6 * 30 * DAY); sql.push(`INSERT OR IGNORE INTO downloads (user_key,item_id,version_id,day,created_at) VALUES (${q(`demo-${i}-${k}`)},${q(id)},${q(vid)},${q(new Date(t).toISOString().slice(0, 10))},${t});`); }
  sql.push(`UPDATE items SET downloads = (SELECT COUNT(*) FROM downloads WHERE item_id = ${q(id)}) * 7 WHERE id = ${q(id)};`);
  if (price > 0) for (let k = 0; k < Math.floor(rnd() * 14 + 3); k++) {
    const t = now - Math.floor(rnd() * 30 * DAY), oid = `odemo${i}_${k}`;
    sql.push(`INSERT OR IGNORE INTO users (id,email,name,password_hash,created_at) VALUES (${q("ub" + i + k)},${q(`b${i}${k}@demo.local`)},'مشترٍ تجريبي','x',${t});`);
    sql.push(`INSERT OR IGNORE INTO orders (id,number,user_id,item_id,publisher_id,amount,commission,method,status,payment_ref,payer_name,created_at,paid_at) VALUES (${q(oid)},${q(`BM-DEMO-${i}${k}`)},${q("ub" + i + k)},${q(id)},${q(pub)},${price},${Math.round(price * 0.15)},'bankak','paid',${q(`DEMO${i}${k}`)},'مشترٍ تجريبي',${t},${t});`);
    sql.push(`INSERT OR IGNORE INTO ledger (id,publisher_id,kind,amount,order_id,available_at,created_at) VALUES (${q("l" + oid)},${q(pub)},'sale',${price},${q(oid)},${t + 14 * DAY},${t});`);
    sql.push(`INSERT OR IGNORE INTO ledger (id,publisher_id,kind,amount,order_id,available_at,created_at) VALUES (${q("lc" + oid)},${q(pub)},'commission',${-Math.round(price * 0.15)},${q(oid)},${t + 14 * DAY},${t});`);
  }
});
// Work waiting for the team (queues)
const queue = [["تطبيق مراسلة سريع", "app", "red", 80], ["لعبة الأرقام", "game", "green", 30], ["مذكرة الصف الثامن", "book", "green", 20], ["متتبع المصروفات", "app", "yellow", 50], ["رحلة إلى سواكن", "game", "yellow", 8]];
queue.forEach(([title, type, risk, hoursAgo], i) => {
  const pub = pubs[i % 3][0], id = `iq${i}`, vid = `vq${i}`, t = now - hoursAgo * 3600e3, cat = { app: "tools", game: "puzzle", book: "curriculum" }[type];
  sql.push(`INSERT OR IGNORE INTO items (id,publisher_id,type,slug,title,category,status,created_at,updated_at) VALUES (${q(id)},${q(pub)},${q(type)},${q("queue-" + i)},${q(title)},${q(cat)},'in_review',${t},${t});`);
  sql.push(`INSERT OR IGNORE INTO versions (id,item_id,seq,version_name,version_code,size,sha256,package_name,cert_sha256,permissions_json,scan_json,risk,stage,submitted_at,scanned_at,created_at,meta_json,ownership_json,declaration_json) VALUES (${q(vid)},${q(id)},1,'1.0',1,${Math.floor(rnd() * 30e6 + 2e6)},'demo',${type === "book" ? "NULL" : q("sd.demo.q" + i)},${type === "book" ? "NULL" : q("AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:" + String(10 + i))},${q(perms)},${q(type === "book" ? JSON.stringify({ kind: "pdf", findings: [] }) : scan(risk))},${q(risk)},'human_review',${t},${t + 60e3},${t},${q(JSON.stringify({ title, price: i % 2 ? 1000 : 0, description: "وصف تجريبي للمعاينة يشرح ما يفعله العمل.", icon: ((sl) => `media/${pubs[items.findIndex((x) => x[1] === sl) % 3][0]}/${sl}.png`)(["azkar", "huroof", "kids-colors", "bankak-calc", "nile-quest"][i]) }))},${q(JSON.stringify({ note: "شرح ملكية تجريبي للمعاينة" }))},${q(JSON.stringify({ at: t, ip: "127.0.0.1" }))});`);
  sql.push(`INSERT INTO notifications (id,kind,title,body,url,roles,created_at) VALUES (${q("nq" + i)},${q(risk === "red" ? "submission.red" : "submission.new")},${q(`${risk === "red" ? "⛔" : "📦"} عمل جديد للمراجعة: «${title}»`)},${q({ red: "🔴 خطر", yellow: "🟡 يحتاج انتباه", green: "🟢 سليم" }[risk])},${q("/review/" + vid)},'content_reviewer,sysadmin',${t + 60e3});`);
});
for (const [st, n] of [["rejected", 3], ["changes_requested", 2], ["auto_rejected", 4]]) for (let i = 0; i < n; i++) {
  const t = now - Math.floor(rnd() * 25 + 1) * DAY;
  sql.push(`INSERT OR IGNORE INTO versions (id,item_id,seq,stage,risk,submitted_at,decided_at,created_at,scan_json) VALUES (${q(`vx${st}${i}`)},'idemo0',${10 + i + (st.length)},${q(st)},${q(st === "auto_rejected" ? "red" : "yellow")},${t},${t + 30 * 3600e3},${t},${q(JSON.stringify({ findings: [{ level: st === "auto_rejected" ? "red" : "yellow", code: st === "auto_rejected" ? "debuggable" : "critical_perms", ar: "تجريبي" }] }))});`);
}
sql.push(`INSERT OR IGNORE INTO kyc_cases (id,user_id,kind,doc_type,doc_last4,challenge,data_json,files_json,status,created_at) VALUES ('kdemo1','upub2','identity','passport','4821','482-913',${q(JSON.stringify({ legalName: "سارة عثمان إبراهيم", country: "السعودية", city: "الرياض", birthDate: "1994-02-11", phone: "+966500000000", docExpiry: "2031-01-01" }))},'[]','pending',${now - 30 * 3600e3});`);
sql.push(`INSERT OR IGNORE INTO orders (id,number,user_id,item_id,publisher_id,amount,commission,method,status,payment_ref,payer_name,created_at) VALUES ('opend1','BM-DEMO-P1','ub20','idemo9','upub1',3900,585,'bankak','awaiting_verification','TRX55120','مشترٍ تجريبي',${now - 2 * 3600e3}),('opend2','BM-DEMO-P2','ub21','idemo7','upub2',2500,375,'bankak','awaiting_verification','TRX55121','اسم مختلف',${now - 5 * 3600e3});`);
sql.push(`INSERT OR IGNORE INTO payouts (id,publisher_id,amount,method_json,status,created_at) VALUES ('pdemo1','upub2',62000,${q(JSON.stringify({ method: "bankak", holder: "اسم تجريبي", account: "5550001", bankName: "بنك الخرطوم" }))},'requested',${now - 20 * 3600e3});`);
sql.push(`INSERT OR IGNORE INTO reports (id,target_type,target_id,reason,details,created_at) VALUES ('rdemo1','copyright','idemo11','حقوق ملكية','هذا الديوان منشور سابقاً باسمي دون إذن',${now - 9 * 3600e3});`);
writeFileSync(process.env.DEMO_SQL || "demo.sql", sql.join("\n"));
execFileSync("npx", ["wrangler", "d1", "execute", "albushra-market-db", "--local", "--file", process.env.DEMO_SQL || "demo.sql"], { stdio: "inherit" });
console.log(`demo rows: ${sql.length}`);
