// Storefront pages. Every page has a real, shareable URL (SEO + Open Graph).
import { html, esc, notFound, redirect, HttpError } from "../lib/http.js";
import { all, one, settings, parse } from "../lib/db.js";
import { listItems, itemDetail, TYPE_AR, card, CARD_SQL, banners } from "../lib/catalog.js";
import { mediaUrl } from "../lib/files.js";
import { layout, rail, cardHtml, gcard, rankRow, ptabs, bannerCarousel, ICON, ar, money, size, date, compact, RISK } from "./ui.js";
import { POLICIES, HELP } from "../content/policies.js";
import { transparency } from "../api/public.js";
import { liveSponsored } from "../api/engage.js";
import { ageOk, trackView, listPage } from "../api/content.js";
import { giftView } from "../api/wallet.js";

const TYPES = { apps: "app", games: "game", books: "book" };
// Kids mode: only works rated for the chosen age.
const kf = (c, arr) => (c.user && c.user.kids_age ? arr.filter((x) => ageOk(x.age, c.user.kids_age)) : arr);
const TYPE_TITLE = { app: "التطبيقات", game: "الألعاب", book: "الكتب" };

export function pageRoutes(r) {
  r.on("GET", "/", home);
  for (const [path, type] of Object.entries(TYPES)) r.on("GET", `/${path}`, (c) => typePage(c, type));
  r.on("GET", "/category/:slug", categoryPage);
  r.on("GET", "/top", topPage);
  r.on("GET", "/categories", categoriesPage);
  for (const t of ["app", "game", "book"]) r.on("GET", `/${t}/:slug`, (c) => itemPage(c, t));
  r.on("GET", "/store/:slug", storePage);
  r.on("GET", "/search", searchPage);
  r.on("GET", "/collection/:slug", collectionPage);
  r.on("GET", "/android", androidPage);
  r.on("GET", "/read/:slug", readerPage);
  r.on("GET", "/list/:id", (c) => listPage(c, layout, rankRow));
  r.on("GET", "/gift/:code", giftPage);
  r.on("GET", "/offline", offlinePage);
  r.on("GET", "/bundle/:slug", bundlePage);
  r.on("GET", "/transparency", transparencyPage);
  r.on("GET", "/policies/:slug", policyPage);
  r.on("GET", "/help", helpIndex);
  r.on("GET", "/help/:slug", helpPage);
  r.on("GET", "/about", (c) => policyPage({ ...c, params: { slug: "about" } }));
  r.on("GET", "/contact", contactPage);
  r.on("GET", "/robots.txt", (c) => new Response(`User-agent: *\n${c.env.NOINDEX ? "Disallow: /" : "Disallow: /account\nDisallow: /publisher\nDisallow: /api/\nDisallow: /dl/"}\nSitemap: ${c.url.origin}/sitemap.xml\n`, { headers: { "content-type": "text/plain" } }));
  r.on("GET", "/sitemap.xml", sitemap);
  // Client-rendered account area (same shell; /assets/market.js draws it).
  for (const p of ["/account", "/account/library", "/account/orders", "/account/orders/:n", "/account/settings", "/account/support", "/account/notifications", "/account/wishlist", "/account/following", "/account/apps", "/account/wallet", "/account/topups/:n", "/account/lists", "/account/kids", "/account/security", "/account/stats", "/login", "/register", "/forgot", "/verify", "/checkout/:n"]) {
    r.on("GET", p, (c) => html(layout(c, { title: "حسابي", body: '<div id="app" class="app-shell"><div class="spin" aria-label="جارٍ التحميل"></div></div>', tab: "account", noindex: true, page: "account" })));
  }
}

async function home(c) {
  const st = await settings(c.env);
  const [bn, apps, games, books, top, pinned, t, ours, soon, cols, spons] = await Promise.all([
    banners(c.env, 5),
    listItems(c.env, { type: "app", limit: 12 }),
    listItems(c.env, { type: "game", limit: 12 }),
    listItems(c.env, { type: "book", limit: 12 }),
    listItems(c.env, { sort: "top", limit: 5 }),
    one(c.env, `${CARD_SQL} WHERE i.status = 'published' AND i.pinned = 1 AND i.type = 'book' ORDER BY i.published_at LIMIT 1`),
    transparency(c.env),
    listItems(c.env, { store: "albushra", limit: 12 }),
    all(c.env, `${CARD_SQL} WHERE i.status = 'coming_soon' ORDER BY i.prereg_count DESC, i.updated_at DESC LIMIT 12`).then((r) => r.map(card)),
    homeCollections(c.env),
    liveSponsored(c.env, c, "banner", Number(st.promo_max_banner || 2)),
  ]);
  const K = (a) => kf(c, a);
  [apps, games, books, top, ours, soon].forEach((a) => { const f = [...K(a)]; a.length = 0; a.push(...f); });
  for (const col of cols) col.items = K(col.items);
  spons.splice(0, spons.length, ...[...K(spons)]);
  bn.splice(0, bn.length, ...[...K(bn)]);
  const guide = pinned ? card(pinned) : null;
  const trustSlide = { html: `<div class="deco"><i></i><i></i><i></i></div><span class="btext"><span class="blabel">${ICON.shield} ثقة يمكنك التحقق منها</span>
    <span class="bt"><b>كل ناشر موثّق، وكل عمل مفحوص قبل أن يصلك</b></span>
    <span class="bsum">${ar(t.verified_publishers)} ناشر موثّق • ${ar(t.published_items)} عمل مفحوص • بصمة توقيع لكل تطبيق</span>
    <a class="bcta" href="/transparency">تقرير الشفافية</a></span>` };
  const guideSlide = guide ? { html: `<span class="btext"><span class="blabel">${ICON.pin} الدليل الرسمي — مجاني</span><span class="bt"><b>${esc(guide.title)}</b></span>
    <span class="bsum">كيف تنزّل وتشتري بأمان، وكيف تنشر عملك بحقوق محفوظة</span><a class="bcta" href="${esc(guide.url)}">اقرأ الدليل</a></span>${guide.icon ? `<img class="bcover" src="${esc(guide.icon)}" alt="">` : ""}` } : null;
  const organic = bn.filter((x) => !spons.some((s) => s.id === x.id)).slice(0, 4);
  const slides = [...organic.slice(0, 1), ...spons, ...organic.slice(1), trustSlide, ...(guideSlide ? [guideSlide] : [])];
  const body = `
  ${ptabs("home")}
  ${bannerCarousel(slides)}
  ${rail("جديد ومحدّث حديثاً", [...apps, ...games].sort((x, y) => (y.isNew ? 1 : 0) - (x.isNew ? 1 : 0)).slice(0, 12), "/apps")}
  ${top.length ? `<section class="rail"><header><div><h2>الأكثر تحميلاً</h2><p class="rsub">ترتيب حسب التنزيلات الحقيقية بلا تكرار</p></div><a class="more" href="/top">عرض الكل <span aria-hidden="true">‹</span></a></header><div class="rlist">${top.map((x, i) => rankRow(x, i + 1)).join("")}</div></section>` : ""}
  ${cols[0] ? rail(cols[0].title, cols[0].items, `/collection/${cols[0].slug}`, cols[0].subtitle) : ""}
  ${rail("قريباً — سجّل مسبقاً", soon, null, "يصلك إشعار لحظة النشر")}
  ${rail("ألعاب", games, "/games")}
  ${cols.slice(1).map((x) => rail(x.title, x.items, `/collection/${x.slug}`, x.subtitle)).join("")}
  ${rail("من البشرى للتكنولوجيا", ours, "/store/albushra", "تطبيقات وألعاب الناشر المؤسس")}
  ${rail("الكتب", books, "/books")}
  <section class="promise compact">
    <div class="pgrid">
      <a href="/help/how-review">${ICON.verified}<b>ناشر موثّق قبل أي عمل</b><span>هوية رسمية ومطابقة وجه حي</span></a>
      <a href="/help/how-review">${ICON.shield}<b>فحص معلن لكل إصدار</b><span>أذونات، تتبّع، برمجيات خبيثة، تجربة بشرية</span></a>
      <a href="/help/verify-file">${ICON.key}<b>حماية من اختطاف التطبيقات</b><span>التحديث بتوقيع مختلف يُوقف آلياً</span></a>
      <a href="/policies/refunds">${ICON.check}<b>استرداد مكتوب</b><span>خلال 7 أيام إن لم يعمل</span></a>
    </div>
    <a class="cta" href="/publisher">لديك تطبيق أو لعبة أو كتاب؟ انشره مجاناً ←</a>
  </section>`;
  return html(layout(c, {
    body, canonical: "/", tab: "home", page: "home",
    jsonld: [{ "@context": "https://schema.org", "@type": "WebSite", name: "سوق بشرى الرقمي", url: c.url.origin, inLanguage: ["ar", "en"], potentialAction: { "@type": "SearchAction", target: `${c.url.origin}/search?q={q}`, "query-input": "required name=q" } },
      { "@context": "https://schema.org", "@type": "Organization", name: "البشرى للتكنولوجيا", alternateName: "Al-Bushra Technology", url: "https://albushra.app", logo: `${c.url.origin}/assets/brand/mark-512.png` }],
  }), 200, { "cache-control": "public, max-age=60" });
}

async function homeCollections(env) {
  const cols = await all(env, "SELECT * FROM collections WHERE status = 'published' AND on_home = 1 ORDER BY sort, created_at LIMIT 6");
  if (!cols.length) return [];
  const rows = await all(env, `${CARD_SQL.replace("SELECT i.id,", "SELECT ci.collection_id, i.id,")} JOIN collection_items ci ON ci.item_id = i.id
    WHERE ci.collection_id IN (${cols.map(() => "?").join(",")}) AND i.status IN ('published','coming_soon') ORDER BY ci.sort`, ...cols.map((x) => x.id));
  return cols.map((x) => ({ ...x, items: rows.filter((r) => r.collection_id === x.id).map(card) })).filter((x) => x.items.length);
}

async function collectionPage(c) {
  const col = await one(c.env, "SELECT * FROM collections WHERE slug = ? AND status = 'published'", c.params.slug);
  if (!col) throw notFound("المجموعة غير موجودة");
  const items = kf(c, (await all(c.env, `${CARD_SQL} JOIN collection_items ci ON ci.item_id = i.id WHERE ci.collection_id = ? AND i.status IN ('published','coming_soon') ORDER BY ci.sort`, col.id)).map(card));
  const body = `${ptabs("")}<header class="colh"><span class="blabel">مجموعة مختارة</span><h1>${esc(col.title)}</h1>${col.subtitle ? `<p class="muted">${esc(col.subtitle)}</p>` : ""}</header>
    ${items.length ? `<div class="rlist">${items.map((x, i) => rankRow(x, i + 1)).join("")}</div>` : '<div class="empty"><p>لا أعمال في هذه المجموعة حالياً.</p></div>'}`;
  return html(layout(c, { title: col.title, desc: col.subtitle, body, canonical: `/collection/${col.slug}`, og: items[0]?.icon }), 200, { "cache-control": "public, max-age=120" });
}

async function bundlePage(c) {
  const b = await one(c.env, "SELECT b.*, p.store_name, p.slug AS store_slug FROM bundles b JOIN publishers p ON p.user_id = b.publisher_id WHERE b.slug = ? AND b.status = 'active'", c.params.slug);
  if (!b) throw notFound("الحزمة غير متاحة");
  const items = (await all(c.env, `${CARD_SQL} JOIN bundle_items x ON x.item_id = i.id WHERE x.bundle_id = ? AND i.status = 'published'`, b.id)).map(card);
  const worth = items.reduce((a, x) => a + (x.price || 0), 0);
  const save = worth > b.price ? Math.round(((worth - b.price) / worth) * 100) : 0;
  const body = `<article class="item bundle" data-bundle="${esc(b.id)}" data-price="${b.price}" data-title="${esc(b.title)}">
    <header class="colh"><span class="blabel">حزمة • ${ar(items.length)} أعمال</span><h1>${esc(b.title)}</h1>
      <p><a class="istore" href="/store/${esc(b.store_slug)}">${esc(b.store_name)}</a></p>${b.description ? `<p class="muted">${esc(b.description)}</p>` : ""}</header>
    <div class="bprice"><b>${money(b.price)}</b>${worth > b.price ? `<s>${money(worth)}</s><span class="save">وفّر ${ar(save)}٪</span>` : ""}</div>
    <div class="iact2"><button class="btn install" data-get>شراء الحزمة بـ ${money(b.price)}</button></div>
    <p class="fine">تحصل على كل الأعمال في مكتبتك فور تأكيد الدفع. الاسترداد يشمل الحزمة كاملة.</p>
    <div class="rlist">${items.map((x) => rankRow(x, 0)).join("")}</div></article>`;
  return html(layout(c, { title: b.title, desc: b.description, body, canonical: `/bundle/${b.slug}`, og: items[0]?.icon, page: "item" }));
}

async function readerPage(c) {
  const it = await itemDetail(c.env, c.params.slug, { viewer: c.user });
  if (!it || it.type !== "book" || it.soon) throw notFound("الكتاب غير موجود");
  if (it.audio) {
    const abody = `<div class="listen" data-listen="${esc(it.id)}" data-title="${esc(it.title)}" data-price="${it.price}" data-back="${esc(it.url)}">
      <header class="rbar"><a class="rback" href="${esc(it.url)}" aria-label="رجوع">‹</a><b class="rtitle">${esc(it.title)}</b></header>
      <div class="lcard">${it.icon ? `<img class="lcover" src="${esc(it.icon)}" alt="">` : ""}<h1>${esc(it.title)}</h1><p class="muted">${esc((it.book || {}).author || it.store.name)}</p>
        <div class="lmsg"><div class="spin" aria-label="جارٍ التحميل"></div></div>
        <audio preload="metadata" hidden></audio>
        <div class="lctl" hidden><input type="range" class="lseek" min="0" max="1000" value="0" aria-label="موضع الاستماع"><div class="ltime"><span class="lcur">0:00</span><span class="ldur">0:00</span></div>
          <div class="lbtns"><button type="button" data-skip="-15" aria-label="رجوع 15 ثانية">−١٥</button><button type="button" class="lplay" aria-label="تشغيل">${ICON.play}</button><button type="button" data-skip="30" aria-label="تقديم 30 ثانية">+٣٠</button></div>
          <div class="lrate"><button type="button" data-rate>١×</button><button type="button" data-save hidden>حفظ للاستماع دون اتصال</button></div></div>
        <div class="rend" hidden></div></div></div>`;
    return html(layout(c, { title: `استماع: ${it.title}`, body: abody, noindex: true, page: "reader" }));
  }
  const body = `<div class="reader" data-reader="${esc(it.id)}" data-title="${esc(it.title)}" data-price="${it.price}" data-back="${esc(it.url)}">
    <header class="rbar"><a class="rback" href="${esc(it.url)}" aria-label="رجوع">‹</a><b class="rtitle">${esc(it.title)}</b>
      <span class="rpage" aria-live="polite"></span>
      <span class="rtools"><button type="button" data-z="-1" aria-label="تصغير">−</button><button type="button" data-z="1" aria-label="تكبير">+</button><button type="button" data-night aria-label="قراءة ليلية">☾</button><button type="button" data-save hidden aria-label="حفظ للقراءة دون اتصال">${ICON.dl}</button></span></header>
    <div class="rmsg"><div class="spin" aria-label="جارٍ التحميل"></div></div>
    <div class="rpages" dir="ltr"></div>
    <div class="rend" hidden></div></div>`;
  return html(layout(c, { title: `قراءة: ${it.title}`, body, noindex: true, page: "reader" }));
}

async function giftPage(c) {
  const g = await giftView(c.env, c.params.code);
  if (!g) throw notFound("رمز الهدية غير صحيح");
  const what = g.kind === "credit" ? `بطاقة هدية بقيمة <b>${money(g.amount)}</b>` : `<b>${esc(g.title || "")}</b>`;
  const body = `<article class="giftcard" data-gift="${esc(g.code)}"><div class="gbox">${ICON.gift}<span class="blabel">هدية من سوق بشرى</span>
    ${g.icon ? `<img class="gicon" src="${esc(g.icon)}" alt="">` : ""}<h1>${g.from ? `${esc(g.from)} أهداك` : "وصلتك هدية"}</h1><p class="gwhat">${what}</p>
    ${g.message ? `<blockquote>${esc(g.message)}</blockquote>` : ""}
    ${g.status === "active" ? '<button class="btn install" type="button" data-claim>استلم الهدية</button><p class="fine">تحتاج حساباً في السوق (مجاني). تُضاف الهدية لمكتبتك أو محفظتك فوراً.</p>'
      : `<p class="note">${g.status === "claimed" ? "استُلمت هذه الهدية." : "هذه الهدية لم تعد صالحة."}</p>`}
    ${g.url ? `<p><a href="${esc(g.url)}">عن ${esc(g.title)}</a></p>` : ""}</div></article>`;
  return html(layout(c, { title: "هدية لك", desc: "وصلتك هدية من سوق بشرى الرقمي", body, noindex: true, page: "gift" }));
}

function offlinePage(c) {
  const body = `<section class="offline" data-offline><header class="colh"><span class="blabel">دون اتصال</span><h1>مكتبتي على هذا الجهاز</h1><p class="muted">الكتب والكتب الصوتية التي حفظتها تعمل بلا إنترنت. احفظ أي كتاب اشتريته من زر الحفظ في القارئ.</p></header>
    <div class="olist"><div class="spin" aria-label="جارٍ التحميل"></div></div></section>`;
  return html(layout(c, { title: "مكتبتي دون اتصال", body, noindex: true, page: "offline" }), 200, { "cache-control": "no-cache" });
}

async function androidPage(c) {
  const app = await one(c.env, `${CARD_SQL} WHERE i.package_name = 'app.albushra.store' AND i.status = 'published'`);
  const it = app ? card(app) : null;
  const body = `<article class="doc android-page"><header class="colh"><span class="blabel">تطبيق أندرويد</span><h1>سوق بشرى على جوالك</h1><p class="muted">تثبيت مباشر بلا Chrome، وتحديثات تلقائية، وتحقق من كل ملف على جهازك قبل تثبيته.</p></header>
    <ul class="feat">
      <li>${ICON.shield}<b>تحقق قبل التثبيت</b><span>يطابق التطبيق بصمة الملف وشهادة توقيع الناشر المعتمد على جهازك، ويرفض أي ملف مختلف.</span></li>
      <li>${ICON.dl}<b>تحديثات تلقائية</b><span>يفحص تطبيقاتك المثبتة من السوق ويحدّثها بإصدارات مفحوصة فقط، على الواي فاي إن أردت.</span></li>
      <li>${ICON.bell}<b>إشعارات فورية</b><span>نزول الأسعار، والإصدارات الجديدة من متاجر تتابعها، وحالة طلباتك.</span></li>
      <li>${ICON.lock}<b>خصوصيتك أولاً</b><span>قائمة تطبيقاتك تبقى في جوالك؛ يسأل التطبيق فقط عن التطبيقات الموجودة في السوق.</span></li>
    </ul>
    ${it ? `<p><a class="btn install" href="${esc(it.url)}">تنزيل تطبيق سوق بشرى ${it.version ? `(${esc(it.version)})` : ""}</a></p><p class="fine">التطبيق نفسه منشور في السوق ومر بنفس الفحص والمراجعة. بعد التنزيل اسمح للمتصفح بالتثبيت مرة واحدة.</p>`
      : '<p class="note">التطبيق قيد المراجعة النهائية وسيُتاح هنا قريباً.</p>'}
  </article>`;
  return html(layout(c, { title: "تطبيق أندرويد", desc: "تثبيت مباشر وتحديثات تلقائية وتحقق من التوقيع على جهازك", body, canonical: "/android" }));
}

async function topPage(c) {
  const type = TYPES[c.url.searchParams.get("in")] || null;
  const items = kf(c, await listItems(c.env, { type, sort: "top", limit: 50 }));
  const body = `${ptabs("top")}
    <header class="ph"><h1>الأكثر تحميلاً</h1><nav class="seg">${[["", "الكل"], ["apps", "تطبيقات"], ["games", "ألعاب"], ["books", "كتب"]].map(([k, t]) => `<a href="/top${k ? `?in=${k}` : ""}"${(c.url.searchParams.get("in") || "") === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav></header>
    <p class="muted small">الترتيب بالتنزيلات الحقيقية: تنزيل واحد لكل حساب أو جهاز، لا نقرات.</p>
    ${items.length ? `<div class="rlist">${items.map((x, i) => rankRow(x, i + 1)).join("")}</div>` : '<div class="empty"><p>لا توجد أعمال منشورة بعد.</p></div>'}`;
  return html(layout(c, { title: "الأكثر تحميلاً", body, canonical: "/top", tab: "top" }), 200, { "cache-control": "public, max-age=120" });
}

async function categoriesPage(c) {
  const cats = await all(c.env, "SELECT c.*, (SELECT COUNT(*) FROM items i WHERE i.category = c.slug AND i.status = 'published') AS n FROM categories c ORDER BY c.type, c.sort");
  const block = (type, title) => `<section class="rail"><header><h2>${title}</h2></header><div class="catgrid">${cats.filter((x) => x.type === type).map((x) => `<a href="/category/${x.slug}"><b>${esc(x.name_ar)}</b><span>${ar(x.n)}</span></a>`).join("")}</div></section>`;
  const body = `${ptabs("cats")}<header class="ph"><h1>الفئات</h1></header>${block("app", "التطبيقات")}${block("game", "الألعاب")}${block("book", "الكتب")}`;
  return html(layout(c, { title: "الفئات", body, canonical: "/categories" }), 200, { "cache-control": "public, max-age=300" });
}

function sortTabs(c, base) {
  const s = c.url.searchParams.get("sort") || "new";
  return `<nav class="seg" aria-label="ترتيب">${[["new", "الأحدث"], ["top", "الأكثر تحميلاً"], ["rated", "الأعلى تقييماً"]].map(([k, t]) => `<a href="${base}?sort=${k}"${s === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav>`;
}

async function typePage(c, type) {
  const cats = await all(c.env, "SELECT * FROM categories WHERE type = ? ORDER BY sort", type);
  const items = kf(c, await listItems(c.env, { type, sort: c.url.searchParams.get("sort") || "new", limit: 48 }));
  const path = Object.keys(TYPES).find((k) => TYPES[k] === type);
  const body = `${ptabs(path)}<header class="ph"><h1>${TYPE_TITLE[type]}</h1>${sortTabs(c, `/${path}`)}</header>
    <nav class="chips" aria-label="الفئات">${cats.map((k) => `<a href="/category/${k.slug}">${esc(k.name_ar)}</a>`).join("")}</nav>
    ${items.length ? `<div class="ggrid">${items.map((i) => gcard(i)).join("")}</div>` : empty(type)}`;
  return html(layout(c, { title: TYPE_TITLE[type], body, canonical: `/${path}`, tab: path }), 200, { "cache-control": "public, max-age=60" });
}

async function categoryPage(c) {
  const cat = await one(c.env, "SELECT * FROM categories WHERE slug = ?", c.params.slug);
  if (!cat) throw notFound();
  const items = kf(c, await listItems(c.env, { category: cat.slug, sort: c.url.searchParams.get("sort") || "new", limit: 48 }));
  const path = Object.keys(TYPES).find((k) => TYPES[k] === cat.type);
  const body = `<nav class="crumbs"><a href="/${path}">${TYPE_TITLE[cat.type]}</a> ‹ <span>${esc(cat.name_ar)}</span></nav>
    <header class="ph"><h1>${esc(cat.name_ar)}</h1>${sortTabs(c, `/category/${cat.slug}`)}</header>
    ${items.length ? `<div class="ggrid">${items.map((i) => gcard(i)).join("")}</div>` : empty(cat.type)}`;
  return html(layout(c, { title: `${cat.name_ar} — ${TYPE_TITLE[cat.type]}`, body, canonical: `/category/${cat.slug}`, tab: path }));
}

// Join a Google Play closed test in order: group → become a tester → install from Play.
function playBox(it, primary) {
  const pl = it.play;
  const steps = [
    ...(pl.group ? [["group", pl.group, "انضم لقروب المختبرين", "بنفس حساب Gmail الذي في هاتفك"]] : []),
    ...(pl.testing ? [["testing", pl.testing, "أصبح مختبِراً", "افتح رابط الاختبار واضغط «أصبح مختبِراً»"]] : []),
    ["store", pl.store, "ثبّت من Google Play", pl.testing ? "قد يستغرق ظهور التطبيق دقائق بعد الانضمام" : "يفتح صفحة التطبيق في Google Play"],
  ];
  return `<section class="playbox${primary ? " primary" : ""}" data-play="${esc(it.packageName || "")}" data-steps="${steps.length}">
    ${primary ? "" : `<h2>${ICON.play} متاح أيضاً على Google Play${pl.mode === "testing" ? " (اختبار مغلق)" : ""}</h2>`}
    ${primary ? `<button class="btn install" type="button" data-joinplay>${pl.mode === "testing" ? "الانضمام للتجربة" : "التثبيت من Google Play"}</button>` : ""}
    ${pl.mode === "testing" ? '<p class="fine">التطبيق في مرحلة الاختبار المغلق على Google Play. الخطوات بالترتيب:</p>' : ""}
    <ol class="psteps">${steps.map(([k, href, t, sub], n) => `<li data-k="${k}"><a href="${esc(href)}" target="_blank" rel="noopener" data-step="${n}"><span class="pn">${ar(n + 1)}</span><span><b>${t}</b><small>${sub}</small></span></a></li>`).join("")}</ol>
  </section>`;
}

function empty(type) {
  return `<div class="empty"><p>لا توجد أعمال منشورة هنا بعد.</p><a class="btn" href="/publisher">كن أول من ينشر ${type === "book" ? "كتاباً" : type === "game" ? "لعبة" : "تطبيقاً"}</a></div>`;
}

async function itemPage(c, type) {
  const it = await itemDetail(c.env, c.params.slug, { viewer: c.user });
  if (!it || it.type !== type) throw notFound("هذا العمل غير موجود أو أُوقف");
  if (c.user && c.user.kids_age && !ageOk(it.age, c.user.kids_age)) {
    return html(layout(c, { title: "غير متاح في وضع الأطفال", body: `<div class="empty kidsblock">${ICON.shield}<h1>هذا العمل لعمر ${esc(it.age)}</h1><p>وضع الأطفال مفعّل على هذا الحساب (حتى ${esc(c.user.kids_age)}). يستطيع ولي الأمر تغيير ذلك من الإعدادات.</p><a class="btn" href="/">العودة للرئيسية</a> <a class="btn ghost" href="/account/kids">الإعدادات</a></div>`, noindex: true }));
  }
  if (it.status === "published" && (!c.user || c.user.id !== it.publisherId)) c.waitUntil(trackView(c.env, it.id, c.request.cf && c.request.cf.country).catch(() => {}));
  const v = it.version || {};
  const t = it.trust || {};
  const [riskCls, riskTxt] = RISK[t.risk] || ["", "غير مفحوص"];
  const crit = (t.permissions || []).filter((p) => p.level === "critical");
  const high = (t.permissions || []).filter((p) => p.level === "high");
  const normal = (t.permissions || []).filter((p) => p.level === "normal");
  const similar = (await listItems(c.env, { category: it.category, limit: 10 })).filter((x) => x.id !== it.id);
  const d = it.disclosures || {};
  const isBook = type === "book";
  const bk = it.book || {};
  const owns = it.price > 0 && c.user ? !!(await one(c.env, "SELECT 1 FROM entitlements WHERE user_id = ? AND item_id = ? AND revoked_at IS NULL", c.user.id, it.id)) : false;
  const ownsBook = isBook && owns;
  const readBtn = isBook && !it.soon && it.status === "published" ? `<a class="btn read" href="/read/${esc(it.slug)}">${it.audio ? (it.price > 0 && !ownsBook ? "استمع لعيّنة مجانية" : "استمع الآن") : it.price > 0 && !ownsBook ? "اقرأ عيّنة مجانية" : "اقرأ داخل الموقع"}</a>` : "";
  const stars = it.rating ? `<span class="big">${ar(it.rating)}</span>${ICON.star}<small>${ar(it.ratings)} تقييم</small>` : '<span class="big">جديد</span>';
  const body = `
  ${it.status !== "published" && it.status !== "coming_soon" ? `<p class="banner warn">معاينة: هذا العمل ${it.status === "suspended" ? "موقوف" : "غير منشور"} ولا يراه الجمهور.</p>` : ""}
  <article class="item" data-item="${esc(it.id)}" data-price="${it.price}" data-title="${esc(it.title)}" data-store="${esc(it.publisherId)}"${it.soon ? " data-soon" : ""}${!isBook && v.package && t.cert ? ` data-pkg="${esc(v.package)}" data-vc="${v.code || 0}" data-vname="${esc(v.name || "")}" data-sha="${esc(v.sha256 || "")}" data-cert="${esc(t.cert)}"` : ""}>
    <header class="ih2">
      <div class="iicon${isBook ? " cover" : ""}">${it.icon ? `<img src="${esc(it.icon)}" alt="${esc(it.title)}">` : `<span class="ph">${esc(it.title.slice(0, 1))}</span>`}</div>
      <div class="imeta">
        <h1>${esc(it.title)}</h1>
        <span class="srow"><a class="istore" href="/store/${esc(it.store.slug)}">${esc(it.store.name)}${it.store.verified ? ICON.verified : ""}</a><button class="follow" type="button" data-follow="${esc(it.publisherId)}" aria-pressed="false">متابعة</button></span>
        ${it.external ? `<span class="checks">${it.store.verified ? `<span>${ICON.check}ناشر موثّق</span>` : ""}<span>${ICON.play}على Google Play${it.play.mode === "testing" ? " — اختبار مغلق" : ""}</span></span>` : `<a class="checks" href="#trust">${it.store.verified ? `<span>${ICON.check}ناشر موثّق</span>` : ""}<span class="${riskCls}">${ICON.check}فحص آلي</span>${t.av && t.av.engines ? `<span>${ICON.check}فحص الفيروسات</span>` : ""}${t.reviewedAt ? `<span>${ICON.check}مراجعة بشرية</span>` : ""}</a>`}
      </div>
    </header>
    ${it.external ? playBox(it, true) : `<div class="iact2">${it.soon
      ? `<button class="btn install" data-prereg aria-pressed="false">${ICON.bell} سجّل مسبقاً</button>`
      : `<button class="btn install" data-get>${owns ? `في مكتبتك — ${isBook ? "تنزيل الكتاب" : "تنزيل"}` : it.price ? `شراء بـ ${money(it.price)}` : isBook ? "تنزيل الكتاب" : "تنزيل"}</button>`}<button class="wish" type="button" data-wish aria-pressed="false" aria-label="قائمة الأمنيات">${ICON.heart}</button></div>`}
    ${!it.external && it.play ? playBox(it, false) : ""}
    ${readBtn ? `<div class="iact3">${readBtn}</div>` : ""}
    <div class="iact4"><button type="button" class="chipbtn" data-share data-title="${esc(it.title)}">${ICON.share}<span>مشاركة</span></button><button type="button" class="chipbtn" data-addlist="${esc(it.id)}">${ICON.list}<span>أضف لقائمة</span></button>${it.price > 0 && !it.soon ? `<button type="button" class="chipbtn" data-giftbuy>${ICON.gift}<span>أهدِه لشخص</span></button>` : ""}</div>
    ${it.soon ? `<p class="fine">قريباً: ${it.preregs ? `${ar(it.preregs)} شخص سجّلوا مسبقاً. ` : ""}نرسل لك إشعاراً لحظة نشره بعد اكتمال الفحص والمراجعة.</p>` : ""}
    ${it.bundles.length ? `<div class="bundles">${it.bundles.map((b) => `<a class="bnd" href="/bundle/${esc(b.slug)}"><span class="blabel">حزمة</span><b>${esc(b.title)}</b><span>${ar(b.n)} أعمال بـ ${money(b.price)}${b.worth > b.price ? ` <s>${money(b.worth)}</s>` : ""}</span></a>`).join("")}</div>` : ""}
    ${it.price ? '<p class="fine">السعر نهائي بلا رسوم مخفية. الدفع داخل المنصة فقط. <a href="/policies/refunds">الاسترداد خلال 7 أيام</a> إن لم يعمل أو اختلف عن وصفه.</p>' : ""}
    <dl class="stats2">
      <div><dd>${it.rating ? `${ar(it.rating)} ${ICON.star}` : "جديد"}</dd><dt>${it.ratings ? `${ar(it.ratings)} تقييم` : "لا تقييمات بعد"}</dt></div>
      <div><dd>${it.external ? "—" : compact(it.downloads)}</dd><dt>مرات التنزيل</dt></div>
      <div><dd>${esc(it.age || "4+")}</dd><dt>الفئة العمرية</dt></div>
      <div><dd>${it.external ? "Play" : it.audio ? (t.audio?.minutes ? ar(t.audio.minutes) : "—") : isBook ? (bk.pages ? ar(bk.pages) : t.pdf?.pages ? ar(t.pdf.pages) : "—") : size(v.size)}</dd><dt>${it.external ? "يُثبَّت من" : it.audio ? "دقيقة" : isBook ? "صفحة" : "الحجم"}</dt></div>
    </dl>
    ${it.summary ? `<p class="isum2">${esc(it.summary)}</p>` : ""}
    ${it.video ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(it.video)}" title="فيديو تعريفي" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ""}
    ${it.shots.length ? `<div class="shots" tabindex="0" aria-label="لقطات الشاشة">${it.shots.map((s, n) => `<img src="${esc(s)}" alt="لقطة ${n + 1}" loading="lazy">`).join("")}</div>` : ""}
    <section class="box"><h2>عن ${isBook ? "الكتاب" : type === "game" ? "اللعبة" : "التطبيق"}</h2><div class="desc">${para(it.description)}</div>
      ${isBook ? `<dl class="kv">${[["المؤلف", bk.author], ["الناشر", bk.publisher], ["سنة النشر", bk.year], ["الطبعة", bk.edition], ["ISBN", bk.isbn], ["اللغة", bk.language], ["مصدر النص", bk.source]].filter(([, x]) => x).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>` : ""}
      ${!isBook ? `<ul class="disc">${[[d.ads, "يحتوي إعلانات", "بلا إعلانات"], [d.iap, "مشتريات داخل التطبيق", "بلا مشتريات داخلية"], [d.internet, "يحتاج إنترنت", "يعمل دون إنترنت"], [d.account, "يتطلب حساباً خارجياً", "بلا حساب خارجي"]].map(([on, a, b]) => `<li class="${on ? "y" : "n"}">${on ? a : b}</li>`).join("")}</ul>` : ""}
    </section>
    ${v.notes ? `<section class="box"><h2>ما الجديد</h2><p class="muted">${esc(v.name || "")} • ${date(v.publishedAt)}</p><div class="desc">${para(v.notes)}</div></section>` : ""}

    ${it.external ? `<section class="box"><h2>${ICON.shield} عن التثبيت</h2><p class="muted">هذا التطبيق من البشرى للتكنولوجيا ويُثبَّت من Google Play مباشرة؛ لا نستضيف ملفه هنا، والفحص والتوقيع والتحديثات تتولاها Google Play. لن تجد زر تنزيل في هذه الصفحة.</p><dl class="kv"><div><dt>اسم الحزمة</dt><dd dir="ltr" class="code">${esc(it.packageName || "")}</dd></div></dl></section>` : ""}
    ${it.soon ? `<section class="box"><h2>${ICON.shield} قبل النشر</h2><p class="muted">صفحة «قريباً» اعتمدها فريق السوق. الملف نفسه سيمر بالفحص الآلي والمراجعة البشرية قبل أن يُتاح للتنزيل، وتظهر بطاقة الثقة كاملة عند النشر.</p></section>` : ""}
    ${it.soon || it.external ? "" : `<section class="box trust" id="trust" aria-labelledby="trust-h">
      <h2 id="trust-h">${ICON.shield} بطاقة الثقة</h2>
      <p class="muted">ما فحصناه في هذا ${isBook ? "الكتاب" : "الإصدار"} قبل نشره. البيانات مستخرجة من الملف نفسه، لا من كلام الناشر.</p>
      <div class="tgrid">
        <div class="tcell ${riskCls}"><small>نتيجة الفحص الآلي</small><b>${riskTxt}</b><span>${t.scannedAt ? `فُحص في ${date(t.scannedAt)}` : ""}</span></div>
        <div class="tcell"><small>فحص البرمجيات الخبيثة</small><b>${t.av && t.av.engines ? (t.av.malicious ? `${ar(t.av.malicious)} اكتشاف` : `نظيف في ${ar(t.av.engines)} محرك`) : "تحليل ثابت + مراجعة بشرية"}</b></div>
        <div class="tcell"><small>مراجعة بشرية</small><b>${t.reviewedAt ? `اعتُمد ${date(t.reviewedAt)}` : "—"}</b></div>
        <div class="tcell"><small>الناشر</small><b>${it.store.verified ? `موثّق الهوية منذ ${date(it.store.verifiedAt)}` : "غير موثّق"}</b></div>
      </div>
      ${!isBook ? `
      <h3>الأذونات التي يطلبها <small>(${ar((t.permissions || []).length)})</small></h3>
      ${(t.permissions || []).length ? `<ul class="perms">${[...crit, ...high, ...normal].map((p) => `<li class="lv-${p.level}"><span>${esc(p.ar)}</span><code>${esc(p.short)}</code></li>`).join("")}</ul>` : '<p class="muted">لا يطلب أي أذونات.</p>'}
      ${crit.length ? '<p class="note">⚠️ الأذونات الحمراء حساسة. راجعنا أن لها مبرراً في وظيفة التطبيق، لكن امنحها فقط إن احتجت الميزة.</p>' : ""}
      <h3>مكتبات الإعلانات والتحليلات</h3>
      <p>${t.trackers && t.trackers.length ? t.trackers.map((x) => `<span class="tag">${esc(x)}</span>`).join(" ") : '<span class="tag ok">لم نجد مكتبات تتبّع إعلاني</span>'}</p>
      <h3>التوقيع والتحقق</h3>
      <dl class="kv">
        <div><dt>اسم الحزمة</dt><dd dir="ltr" class="code">${esc(v.package || "—")}</dd></div>
        <div><dt>بصمة شهادة التوقيع (SHA-256)</dt><dd dir="ltr" class="hash">${esc(t.cert || "—")}</dd></div>
        <div><dt>مخطط التوقيع</dt><dd dir="ltr" class="code">${esc((t.schemes || []).join(", ") || "—")}</dd></div>
        <div><dt>يعمل على</dt><dd>${v.minSdk ? `أندرويد ${androidName(v.minSdk)} فأحدث` : "—"}</dd></div>
      </dl>
      <p class="muted small">كل تحديثات هذا التطبيق يجب أن تحمل نفس بصمة التوقيع، وإلا يُوقف التحديث آلياً.</p>` : `
      <dl class="kv"><div><dt>نوع الملف</dt><dd>PDF ${esc(t.pdf?.version || "")} نظيف من السكربتات والإجراءات التلقائية</dd></div></dl>`}
      <dl class="kv"><div><dt>بصمة الملف SHA-256</dt><dd dir="ltr" class="hash" data-copy>${esc(v.sha256 || "—")}</dd></div></dl>
      <p class="muted small">بعد التنزيل يمكنك مطابقة البصمة لتتأكد أن ما وصلك هو نفس الملف الذي فحصناه. <a href="/help/verify-file">كيف؟</a></p>
    </section>`}

    <section class="box"><h2>معلومات</h2><dl class="kv">
      <div><dt>الناشر</dt><dd><a href="/store/${esc(it.store.slug)}">${esc(it.store.name)}</a></dd></div>
      <div><dt>الفئة</dt><dd><a href="/category/${esc(it.category)}">${esc(it.category_ar || "")}</a></dd></div>
      <div><dt>آخر تحديث</dt><dd>${date(v.publishedAt)}</dd></div>
      <div><dt>السعر</dt><dd>${money(it.price)}</dd></div>
    </dl>${it.history.length > 1 ? `<details><summary>سجل الإصدارات (${ar(it.history.length)})</summary><ul class="hist">${it.history.map((h) => `<li><b>${esc(h.version_name || "")}</b> — ${date(h.published_at)}${h.release_notes ? `<br><span class="muted">${esc(h.release_notes.slice(0, 200))}</span>` : ""}</li>`).join("")}</ul></details>` : ""}</section>

    ${it.external ? `<section class="box" id="reviews"><h2>التقييمات</h2><p class="muted">التقييمات والمراجعات لهذا التطبيق على Google Play.</p></section>` : `    <section class="box" id="reviews"><h2>التقييمات والمراجعات</h2>
      <div class="rsum"><div class="rbig"><b>${it.rating ? ar(it.rating) : "—"}</b><span class="stars">${"★".repeat(Math.round(it.rating || 0))}${"☆".repeat(5 - Math.round(it.rating || 0))}</span><small>${ar(it.ratings || 0)} تقييم</small></div>
        <ul class="rdist">${it.dist.map((d) => `<li><span>${ar(d.stars)}★</span><i><b style="width:${it.ratings ? Math.round((d.n / it.ratings) * 100) : 0}%"></b></i></li>`).join("")}</ul></div>
      <p class="muted small">التقييم متاح فقط لمن نزّل العمل أو اشتراه فعلاً.</p>
      <div data-review-form></div>
      ${it.reviews.length ? `<ul class="reviews">${it.reviews.map((rv) => `<li data-rid="${esc(rv.id)}"><header><b>${esc(rv.name)}</b><span class="stars" aria-label="${rv.rating} من 5">${"★".repeat(rv.rating)}${"☆".repeat(5 - rv.rating)}</span><time>${date(rv.created_at)}</time></header>${rv.body ? `<p>${esc(rv.body)}</p>` : ""}
        ${rv.reply ? `<div class="reply"><b>ردّ الناشر</b> <span class="rname">${esc(it.store.name)}</span><time>${date(rv.reply_at)}</time><p>${esc(rv.reply)}</p></div>` : ""}
        <button class="helpful" type="button" data-helpful="${esc(rv.id)}" aria-pressed="false">${ICON.thumb}<span>مفيد</span>${rv.helpful ? `<b>${ar(rv.helpful)}</b>` : "<b></b>"}</button></li>`).join("")}</ul>` : '<p class="muted">لا تقييمات بعد.</p>'}
    </section>`}
    <p class="report-line"><button class="link" data-report="item" data-target="${esc(it.id)}">${ICON.flag} إبلاغ عن هذا العمل</button> · <button class="link" data-report="copyright" data-target="${esc(it.id)}">هذا العمل ينتهك حقوقي</button></p>
  </article>
  ${rail("أعمال مشابهة", similar, `/category/${it.category}`)}`;
  const jsonld = isBook
    ? { "@context": "https://schema.org", "@type": "Book", name: it.title, author: bk.author ? { "@type": "Person", name: bk.author } : undefined, publisher: it.store.name, isbn: bk.isbn || undefined, image: it.icon ? c.url.origin + it.icon : undefined, offers: { "@type": "Offer", price: it.price, priceCurrency: "SDG" }, ...(it.rating ? { aggregateRating: { "@type": "AggregateRating", ratingValue: it.rating, ratingCount: it.ratings } } : {}) }
    : { "@context": "https://schema.org", "@type": type === "game" ? "VideoGame" : "SoftwareApplication", name: it.title, operatingSystem: "Android", applicationCategory: type === "game" ? "GameApplication" : "Application", softwareVersion: v.name, fileSize: size(v.size), image: it.icon ? c.url.origin + it.icon : undefined, author: { "@type": "Organization", name: it.store.name }, offers: { "@type": "Offer", price: it.price, priceCurrency: "SDG" }, ...(it.rating ? { aggregateRating: { "@type": "AggregateRating", ratingValue: it.rating, ratingCount: it.ratings } } : {}) };
  const crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "سوق بشرى", item: c.url.origin + "/" }, { "@type": "ListItem", position: 2, name: TYPE_TITLE[type], item: `${c.url.origin}/${Object.keys(TYPES).find((k) => TYPES[k] === type)}` }, { "@type": "ListItem", position: 3, name: it.title, item: c.url.origin + it.url }] };
  return html(layout(c, { title: it.title, desc: it.summary || it.description.slice(0, 160), body, canonical: it.url, og: it.shots[0] || it.icon, jsonld: [jsonld, crumbs], tab: Object.keys(TYPES).find((k) => TYPES[k] === type), page: "item", noindex: it.status !== "published" }));
}

async function storePage(c) {
  const p = await one(c.env, "SELECT * FROM publishers WHERE slug = ? AND status IN ('verified','pending','draft')", c.params.slug);
  if (!p || p.level < 2) throw notFound("المتجر غير موجود");
  const items = kf(c, await listItems(c.env, { store: p.slug, limit: 60 }));
  const tot = items.reduce((a, i) => a + (i.downloads || 0), 0);
  const followers = (await one(c.env, "SELECT COUNT(*) AS n FROM follows WHERE publisher_id = ?", p.user_id)).n;
  const bundles = await all(c.env, "SELECT b.slug, b.title, b.price, (SELECT COUNT(*) FROM bundle_items x WHERE x.bundle_id = b.id) AS n FROM bundles b WHERE b.publisher_id = ? AND b.status = 'active' ORDER BY b.created_at DESC LIMIT 6", p.user_id);
  const body = `<section class="store-h" data-store="${esc(p.user_id)}">
    <div class="slogo">${p.logo_key ? `<img src="${esc(mediaUrl(p.logo_key))}" alt="">` : `<span class="ph">${esc(p.store_name.slice(0, 1))}</span>`}</div>
    <div><h1>${esc(p.store_name)} ${ICON.verified}</h1><p class="vline">ناشر موثّق الهوية منذ ${date(p.verified_at)}${p.level >= 3 ? " • بائع موثّق مالياً" : ""}${p.country ? ` • ${esc(p.country)}` : ""}</p>
    ${p.bio ? `<p>${esc(p.bio)}</p>` : ""}${p.website ? `<p><a href="${esc(p.website)}" rel="nofollow noopener" target="_blank">${esc(p.website.replace(/^https:\/\//, ""))}</a></p>` : ""}
    <dl class="mini"><div><dt>الأعمال</dt><dd>${ar(items.length)}</dd></div><div><dt>التنزيلات</dt><dd>${compact(tot)}</dd></div></dl>
    <p class="sacts"><button class="follow big" type="button" data-follow="${esc(p.user_id)}" aria-pressed="false">${ICON.bell} متابعة المتجر</button>${followers ? `<span class="muted small">${ar(followers)} متابع</span>` : ""}</p>
    <button class="link" data-report="store" data-target="${esc(p.user_id)}">${ICON.flag} إبلاغ عن المتجر</button></div></section>
    ${bundles.length ? `<section class="rail"><header><h2>حزم بسعر أقل</h2></header><div class="bundles">${bundles.map((b) => `<a class="bnd" href="/bundle/${esc(b.slug)}"><span class="blabel">حزمة</span><b>${esc(b.title)}</b><span>${ar(b.n)} أعمال بـ ${money(b.price)}</span></a>`).join("")}</div></section>` : ""}
    ${items.length ? `<div class="grid">${items.map((i) => cardHtml(i)).join("")}</div>` : '<p class="empty">لا أعمال منشورة بعد.</p>'}`;
  return html(layout(c, { title: p.store_name, desc: p.bio || `أعمال ${p.store_name} على سوق بشرى`, body, canonical: `/store/${p.slug}`, og: mediaUrl(p.logo_key) }));
}

async function searchPage(c) {
  const q = (c.url.searchParams.get("q") || "").slice(0, 80);
  const type = TYPES[c.url.searchParams.get("in")] || null;
  const items = q ? kf(c, await listItems(c.env, { q, type, sort: "top", limit: 60 })) : [];
  const spons = q && items.length ? kf(c, (await liveSponsored(c.env, c, "search", 1)).filter((s) => !type || s.type === type)) : [];
  const body = `<header class="ph"><h1>${q ? `نتائج «${esc(q)}»` : "البحث"}</h1>
    <nav class="seg">${[["", "الكل"], ["apps", "تطبيقات"], ["games", "ألعاب"], ["books", "كتب"]].map(([k, t]) => `<a href="/search?q=${encodeURIComponent(q)}${k ? `&in=${k}` : ""}"${(c.url.searchParams.get("in") || "") === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav></header>
    ${spons.length ? `<div class="rlist">${spons.map((s) => rankRow(s, 0)).join("")}</div>` : ""}
    ${items.length ? `<div class="grid">${items.map((i) => cardHtml(i)).join("")}</div>` : q ? '<div class="empty"><p>لم نجد نتائج. جرّب كلمة أقصر أو بلا تشكيل.</p></div>' : ""}`;
  return html(layout(c, { title: q ? `بحث: ${q}` : "البحث", body, noindex: true }));
}

async function transparencyPage(c) {
  const t = await transparency(c.env);
  const r = t.reviews || {};
  const total = (r.approved || 0) + (r.rejected || 0) + (r.auto_rejected || 0) + (r.changes || 0);
  const pct = (n) => (total ? `${ar(Math.round(((n || 0) / total) * 100))}٪` : "—");
  const body = `<header class="ph"><h1>تقرير الشفافية</h1><p class="muted">آخر ${ar(t.window_days)} يوماً، يُحدَّث تلقائياً. نؤمن أن الثقة تُبنى بالأرقام لا بالوعود.</p></header>
  <div class="tstats">
    <div><b>${ar(t.verified_publishers)}</b><span>ناشر موثّق الهوية</span></div>
    <div><b>${ar(t.published_items)}</b><span>عمل منشور</span></div>
    <div><b>${ar(total)}</b><span>إصدار رُوجع</span></div>
    <div><b>${r.avg_hours ? ar(Math.round(r.avg_hours)) + " ساعة" : "—"}</b><span>متوسط زمن المراجعة</span></div>
    <div><b>${pct(r.approved)}</b><span>قُبل</span></div>
    <div><b>${pct((r.rejected || 0) + (r.auto_rejected || 0))}</b><span>رُفض (منه ${ar(r.auto_rejected || 0)} آلياً)</span></div>
    <div><b>${ar(t.removed_items)}</b><span>عمل أُوقف أو أُزيل</span></div>
    <div><b>${ar(t.reports?.handled || 0)} / ${ar(t.reports?.n || 0)}</b><span>بلاغ عولج</span></div>
  </div>
  <section class="box"><h2>كيف نراجع؟</h2><ol class="steps"><li><b>حجر آمن</b> — الملف يُرفع لمنطقة معزولة بلا رابط عام ويُحسب بصمته.</li><li><b>فحص آلي</b> — نوع الملف الحقيقي، الأذونات وتركيباتها الخطرة، استمرارية التوقيع، مكتبات التتبّع، المفاتيح المكشوفة، وفحص البرمجيات الخبيثة.</li><li><b>فحص المحتوى والسياسات</b> — الوصف والصور مطابقة، الفئة والتصنيف العمري، الإفصاحات.</li><li><b>تجربة بشرية</b> — تثبيت على جهاز اختبار معزول، أو قراءة الكتاب.</li><li><b>قرار مسبب</b> — قبول أو طلب تعديل أو رفض مع السبب، ويُسجَّل في سجل لا يُعدَّل.</li></ol></section>`;
  return html(layout(c, { title: "تقرير الشفافية", body, canonical: "/transparency" }), 200, { "cache-control": "public, max-age=300" });
}

async function policyPage(c) {
  const p = POLICIES[c.params.slug];
  if (!p) throw notFound();
  const s = await settings(c.env);
  const text = p.body.replaceAll("{commission}", s.commission_pct).replaceAll("{hold}", s.hold_days).replaceAll("{min}", ar(Number(s.min_payout))).replaceAll("{support}", s.support_email).replaceAll("{security}", s.security_email).replaceAll("{retention}", s.kyc_retention_days);
  const body = `<article class="doc"><nav class="crumbs"><a href="/help">المساعدة</a> ‹ <span>السياسات</span></nav><h1>${esc(p.title)}</h1>
    <p class="muted">الإصدار ${esc(p.version)} • سارية من ${esc(p.date)}</p><p class="note en-only">النص المعتمد لهذه الصفحة بالعربية؛ النسخة الإنجليزية الكاملة قريباً.</p>${md(text)}
    <nav class="doc-nav">${Object.entries(POLICIES).filter(([k]) => k !== "about").map(([k, x]) => `<a href="/policies/${k}"${k === c.params.slug ? ' aria-current="page"' : ""}>${esc(x.title)}</a>`).join("")}</nav></article>`;
  return html(layout(c, { title: p.title, body, canonical: c.params.slug === "about" ? "/about" : `/policies/${c.params.slug}` }), 200, { "cache-control": "public, max-age=600" });
}

function helpIndex(c) {
  const body = `<header class="ph"><h1>مركز المساعدة</h1><p class="muted">إجابات سريعة. لم تجد ما تبحث عنه؟ <a href="/contact">راسلنا</a>.</p></header>
    <div class="help-grid">${Object.entries(HELP).map(([k, h]) => `<a class="help-card" href="/help/${k}"><b>${esc(h.title)}</b><span>${esc(h.lead)}</span></a>`).join("")}</div>`;
  return html(layout(c, { title: "مركز المساعدة", body, canonical: "/help" }));
}
async function helpPage(c) {
  const h = HELP[c.params.slug];
  if (!h) throw notFound();
  const s = await settings(c.env);
  const body = `<article class="doc"><nav class="crumbs"><a href="/help">المساعدة</a> ‹ <span>${esc(h.title)}</span></nav><h1>${esc(h.title)}</h1><p class="note en-only">النص المعتمد لهذه الصفحة بالعربية؛ النسخة الإنجليزية الكاملة قريباً.</p>${md(h.body.replaceAll("{security}", s.security_email).replaceAll("{support}", s.support_email).replaceAll("{commission}", s.commission_pct).replaceAll("{hold}", s.hold_days))}</article>`;
  return html(layout(c, { title: h.title, desc: h.lead, body, canonical: `/help/${c.params.slug}` }));
}
async function contactPage(c) {
  const s = await settings(c.env);
  const body = `<article class="doc"><h1>تواصل معنا</h1>
    <p>الدعم: <a href="mailto:${esc(s.support_email)}">${esc(s.support_email)}</a> • الإبلاغ عن ثغرة أمنية: <a href="mailto:${esc(s.security_email)}">${esc(s.security_email)}</a></p>
    <p class="note">⚠️ لا نطلب منك أبداً وثائق هويتك أو تحويل أموال عبر واتساب أو البريد. أي رسالة بهذا المعنى احتيال، أبلغنا عنها.</p>
    <form class="form" data-ticket><h2>أرسل تذكرة دعم</h2>
      <label>بريدك<input name="email" type="email" required autocomplete="email"></label>
      <label>الموضوع<input name="subject" required minlength="3" maxlength="120"></label>
      <label>الرسالة<textarea name="body" required minlength="5" maxlength="5000" rows="6"></textarea></label>
      <button class="btn primary">إرسال</button></form></article>`;
  return html(layout(c, { title: "تواصل معنا", body, canonical: "/contact" }));
}

async function sitemap(c) {
  const items = await all(c.env, "SELECT type, slug, updated_at FROM items WHERE status = 'published' ORDER BY updated_at DESC LIMIT 5000");
  const stores = await all(c.env, "SELECT slug FROM publishers WHERE status = 'verified' LIMIT 2000");
  const cats = await all(c.env, "SELECT slug FROM categories");
  const extra = [
    ...(await all(c.env, "SELECT slug FROM collections WHERE status = 'published'")).map((x) => `/collection/${x.slug}`),
    ...(await all(c.env, "SELECT slug FROM bundles WHERE status = 'active'")).map((x) => `/bundle/${x.slug}`),
    ...(await all(c.env, "SELECT l.id FROM lists l WHERE l.public = 1 AND (SELECT COUNT(*) FROM list_items x WHERE x.list_id = l.id) >= 3 LIMIT 500")).map((x) => `/list/${x.id}`),
  ];
  const urls = ["/", "/apps", "/games", "/books", "/top", "/categories", "/android", "/transparency", "/help", "/about", "/contact", ...extra, ...Object.keys(POLICIES).filter((k) => k !== "about").map((k) => `/policies/${k}`), ...Object.keys(HELP).map((k) => `/help/${k}`), ...cats.map((x) => `/category/${x.slug}`), ...stores.map((x) => `/store/${x.slug}`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${c.url.origin}${u}</loc></url>`).join("")}${items.map((i) => `<url><loc>${c.url.origin}/${i.type}/${i.slug}</loc><lastmod>${new Date(i.updated_at).toISOString().slice(0, 10)}</lastmod></url>`).join("")}</urlset>`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}

export function notFoundPage(c) {
  return html(layout(c, { title: "غير موجود", body: '<div class="empty big"><h1>٤٠٤</h1><p>الصفحة غير موجودة أو نُقلت.</p><a class="btn" href="/">العودة للرئيسية</a></div>', noindex: true }), 404);
}
export function errorPage(e) {
  const c = { url: new URL("https://albushra.app/"), env: {} };
  return html(layout(c, { title: "تعذّر عرض الصفحة", body: `<div class="empty big"><h1>${e.status}</h1><p>${esc(e.message)}</p><a class="btn" href="/">العودة للرئيسية</a></div>`, noindex: true }), e.status);
}

function para(t) {
  return String(t || "").split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
}
// Tiny markdown: ## headings, - lists, **bold**, [text](url), paragraphs.
export function md(src) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((\/[^)\s]*|https:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  return src.trim().split(/(```[\s\S]*?```)/).map((part) => part.startsWith("```")
    ? `<pre class="codeblock" dir="ltr" data-no-tr><code>${esc(part.replace(/^```\w*\n?|\n?```$/g, ""))}</code></pre>`
    : part.trim().split(/\n{2,}/).filter(Boolean).map((b) => {
    if (b.startsWith("## ")) return `<h2>${inline(b.slice(3))}</h2>`;
    if (b.startsWith("### ")) return `<h3>${inline(b.slice(4))}</h3>`;
    if (/^- /.test(b)) return `<ul>${b.split("\n").map((l) => `<li>${inline(l.replace(/^- /, ""))}</li>`).join("")}</ul>`;
    if (/^\d+\. /.test(b)) return `<ol>${b.split("\n").map((l) => `<li>${inline(l.replace(/^\d+\. /, ""))}</li>`).join("")}</ol>`;
    if (b.startsWith("> ")) return `<p class="note">${inline(b.slice(2))}</p>`;
    return `<p>${inline(b).replace(/\n/g, "<br>")}</p>`;
  }).join("")).join("");
}
function androidName(sdk) {
  return { 21: "5", 22: "5.1", 23: "6", 24: "7", 25: "7.1", 26: "8", 27: "8.1", 28: "9", 29: "10", 30: "11", 31: "12", 32: "12L", 33: "13", 34: "14", 35: "15", 36: "16" }[sdk] || `API ${sdk}`;
}
