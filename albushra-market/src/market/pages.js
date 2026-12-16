// Storefront pages. Every page has a real, shareable URL (SEO + Open Graph).
import { html, esc, notFound, redirect, HttpError } from "../lib/http.js";
import { all, one, settings, parse } from "../lib/db.js";
import { listItems, itemDetail, TYPE_AR, card, CARD_SQL } from "../lib/catalog.js";
import { mediaUrl } from "../lib/files.js";
import { layout, rail, cardHtml, ICON, ar, money, size, date, compact, RISK } from "./ui.js";
import { POLICIES, HELP } from "../content/policies.js";
import { transparency } from "../api/public.js";

const TYPES = { apps: "app", games: "game", books: "book" };
const TYPE_TITLE = { app: "التطبيقات", game: "الألعاب", book: "الكتب" };

export function pageRoutes(r) {
  r.on("GET", "/", home);
  for (const [path, type] of Object.entries(TYPES)) r.on("GET", `/${path}`, (c) => typePage(c, type));
  r.on("GET", "/category/:slug", categoryPage);
  for (const t of ["app", "game", "book"]) r.on("GET", `/${t}/:slug`, (c) => itemPage(c, t));
  r.on("GET", "/store/:slug", storePage);
  r.on("GET", "/search", searchPage);
  r.on("GET", "/transparency", transparencyPage);
  r.on("GET", "/policies/:slug", policyPage);
  r.on("GET", "/help", helpIndex);
  r.on("GET", "/help/:slug", helpPage);
  r.on("GET", "/about", (c) => policyPage({ ...c, params: { slug: "about" } }));
  r.on("GET", "/contact", contactPage);
  r.on("GET", "/robots.txt", (c) => new Response(`User-agent: *\n${c.env.NOINDEX ? "Disallow: /" : "Disallow: /account\nDisallow: /publisher\nDisallow: /api/\nDisallow: /dl/"}\nSitemap: ${c.url.origin}/sitemap.xml\n`, { headers: { "content-type": "text/plain" } }));
  r.on("GET", "/sitemap.xml", sitemap);
  // Client-rendered account area (same shell; /assets/market.js draws it).
  for (const p of ["/account", "/account/library", "/account/orders", "/account/orders/:n", "/account/settings", "/account/support", "/account/notifications", "/login", "/register", "/forgot", "/verify", "/checkout/:n"]) {
    r.on("GET", p, (c) => html(layout(c, { title: "حسابي", body: '<div id="app" class="app-shell"><div class="spin" aria-label="جارٍ التحميل"></div></div>', tab: "account", noindex: true, page: "account" })));
  }
}

async function home(c) {
  const [featured, apps, games, books, top, pinned, t] = await Promise.all([
    listItems(c.env, { featured: true, limit: 8 }),
    listItems(c.env, { type: "app", limit: 12 }),
    listItems(c.env, { type: "game", limit: 12 }),
    listItems(c.env, { type: "book", limit: 12 }),
    listItems(c.env, { sort: "top", limit: 12 }),
    one(c.env, `${CARD_SQL} WHERE i.status = 'published' AND i.pinned = 1 AND i.type = 'book' ORDER BY i.published_at LIMIT 1`),
    transparency(c.env),
  ]);
  const guide = pinned ? card(pinned) : null;
  const body = `
  <section class="hero2">
    <div class="deco"><i></i><i></i><i></i></div>
    <div class="inner">
      <div>
        <span class="eyebrow">${ICON.shield} ثقة يمكنك التحقق منها</span>
        <h1>أهلاً بك في سوق بشرى<span>تطبيقات وألعاب وكتب عربية وسودانية، من ناشرين موثّقين، مفحوصة قبل أن تصلك</span></h1>
        <form class="hsearch" action="/search" role="search"><label class="sr" for="hq">بحث</label>${ICON.search}<input id="hq" name="q" type="search" placeholder="ابحث عن تطبيق، لعبة أو كتاب…" enterkeyhint="search" autocomplete="off"></form>
        <div class="pillars">
          <span>${ICON.verified}<b>${ar(t.verified_publishers)}</b> ناشر موثّق</span>
          <span>${ICON.shield}<b>${ar(t.published_items)}</b> عمل مفحوص</span>
          <span>${ICON.key}بصمة توقيع لكل تطبيق</span>
        </div>
      </div>
      ${guide ? `<a class="guide" href="${esc(guide.url)}"><span class="gpin">${ICON.pin} مثبّت</span><img src="${esc(guide.icon || "/assets/brand/mark-192.png")}" alt="" width="84" height="116"><span><small>الدليل الرسمي — مجاني</small><b>${esc(guide.title)}</b><em>كيف تنزّل وتشتري بأمان، وكيف تنشر عملك بحقوق محفوظة</em></span></a>` : ""}
    </div>
  </section>
  ${featured.length ? `<section class="feat" aria-label="مميزة"><div class="row">${featured.map((i) => cardHtml(i, { wide: true })).join("")}</div></section>` : ""}
  ${rail("أحدث التطبيقات", apps, "/apps")}
  ${rail("ألعاب", games, "/games")}
  ${rail("الكتب", books, "/books")}
  ${rail("الأكثر تحميلاً", top, "/apps?sort=top")}
  <section class="promise">
    <h2>لماذا سوق بشرى؟</h2>
    <div class="grid3">
      <article>${ICON.verified}<h3>ناشر موثّق قبل أي عمل</h3><p>هوية رسمية ومطابقة وجه حي لكل صاحب متجر. لا استثناءات.</p></article>
      <article>${ICON.shield}<h3>فحص معلن لكل إصدار</h3><p>تحليل أذونات، كشف مكتبات التتبّع والمفاتيح المكشوفة، وفحص برمجيات خبيثة، ثم تجربة بشرية.</p></article>
      <article>${ICON.key}<h3>حماية من اختطاف التطبيقات</h3><p>أي تحديث بتوقيع مختلف يُوقف آلياً. ونعرض بصمة SHA-256 لتتحقق بنفسك.</p></article>
      <article>${ICON.lock}<h3>دفع آمن داخل المنصة فقط</h3><p>لا تحوّل لأي رقم خارج صفحة الدفع الرسمية. رقم العملية لا يُستخدم مرتين.</p></article>
      <article>${ICON.check}<h3>استرداد مكتوب</h3><p>ما لا يعمل أو يختلف جوهرياً عن وصفه يُسترد خلال 7 أيام. <a href="/policies/refunds">السياسة</a></p></article>
      <article>${ICON.flag}<h3>شفافية</h3><p>ننشر أرقام المراجعة والرفض والإزالة. <a href="/transparency">تقرير الشفافية</a></p></article>
    </div>
    <a class="cta" href="/publisher">لديك تطبيق أو لعبة أو كتاب؟ انشره مجاناً ←</a>
  </section>`;
  return html(layout(c, {
    body, canonical: "/", tab: "home", page: "home",
    jsonld: { "@context": "https://schema.org", "@type": "WebSite", name: "سوق بشرى الرقمي", url: c.url.origin, potentialAction: { "@type": "SearchAction", target: `${c.url.origin}/search?q={q}`, "query-input": "required name=q" } },
  }), 200, { "cache-control": "public, max-age=60" });
}

function sortTabs(c, base) {
  const s = c.url.searchParams.get("sort") || "new";
  return `<nav class="seg" aria-label="ترتيب">${[["new", "الأحدث"], ["top", "الأكثر تحميلاً"], ["rated", "الأعلى تقييماً"]].map(([k, t]) => `<a href="${base}?sort=${k}"${s === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav>`;
}

async function typePage(c, type) {
  const cats = await all(c.env, "SELECT * FROM categories WHERE type = ? ORDER BY sort", type);
  const items = await listItems(c.env, { type, sort: c.url.searchParams.get("sort") || "new", limit: 48 });
  const path = Object.keys(TYPES).find((k) => TYPES[k] === type);
  const body = `<header class="ph hero-lite"><h1>${TYPE_TITLE[type]}</h1>${sortTabs(c, `/${path}`)}</header>
    <nav class="chips" aria-label="الفئات">${cats.map((k) => `<a href="/category/${k.slug}">${esc(k.name_ar)}</a>`).join("")}</nav>
    ${items.length ? `<div class="grid">${items.map((i) => cardHtml(i)).join("")}</div>` : empty(type)}`;
  return html(layout(c, { title: TYPE_TITLE[type], body, canonical: `/${path}`, tab: path }), 200, { "cache-control": "public, max-age=60" });
}

async function categoryPage(c) {
  const cat = await one(c.env, "SELECT * FROM categories WHERE slug = ?", c.params.slug);
  if (!cat) throw notFound();
  const items = await listItems(c.env, { category: cat.slug, sort: c.url.searchParams.get("sort") || "new", limit: 48 });
  const path = Object.keys(TYPES).find((k) => TYPES[k] === cat.type);
  const body = `<nav class="crumbs"><a href="/${path}">${TYPE_TITLE[cat.type]}</a> ‹ <span>${esc(cat.name_ar)}</span></nav>
    <header class="ph hero-lite"><h1>${esc(cat.name_ar)}</h1>${sortTabs(c, `/category/${cat.slug}`)}</header>
    ${items.length ? `<div class="grid">${items.map((i) => cardHtml(i)).join("")}</div>` : empty(cat.type)}`;
  return html(layout(c, { title: `${cat.name_ar} — ${TYPE_TITLE[cat.type]}`, body, canonical: `/category/${cat.slug}`, tab: path }));
}

function empty(type) {
  return `<div class="empty"><p>لا توجد أعمال منشورة هنا بعد.</p><a class="btn" href="/publisher">كن أول من ينشر ${type === "book" ? "كتاباً" : type === "game" ? "لعبة" : "تطبيقاً"}</a></div>`;
}

async function itemPage(c, type) {
  const it = await itemDetail(c.env, c.params.slug, { viewer: c.user });
  if (!it || it.type !== type) throw notFound("هذا العمل غير موجود أو أُوقف");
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
  const stars = it.rating ? `<span class="big">${ar(it.rating)}</span>${ICON.star}<small>${ar(it.ratings)} تقييم</small>` : '<span class="big">جديد</span>';
  const body = `
  ${it.status !== "published" ? `<p class="banner warn">معاينة: هذا العمل ${it.status === "suspended" ? "موقوف" : "غير منشور"} ولا يراه الجمهور.</p>` : ""}
  <article class="item" data-item="${esc(it.id)}" data-price="${it.price}" data-title="${esc(it.title)}">
    <header class="ih">
      <div class="iicon${isBook ? " cover" : ""}">${it.icon ? `<img src="${esc(it.icon)}" alt="${esc(it.title)}">` : `<span class="ph">${esc(it.title.slice(0, 1))}</span>`}</div>
      <div class="imeta">
        <h1>${esc(it.title)}</h1>
        <a class="istore" href="/store/${esc(it.store.slug)}">${esc(it.store.name)}${it.store.verified ? `${ICON.verified}<span class="vtag">ناشر موثّق</span>` : ""}</a>
        ${it.summary ? `<p class="isum">${esc(it.summary)}</p>` : ""}
        <div class="iact"><button class="btn primary big" data-get>${it.price ? `${ICON.lock} شراء بـ ${money(it.price)}` : isBook ? `${ICON.books} تنزيل الكتاب مجاناً` : `${ICON.dl} تنزيل مجاني`}</button>
        <span class="safe ${riskCls}">${ICON.shield}${riskTxt}</span></div>
        ${it.price ? '<p class="fine">السعر نهائي بلا رسوم مخفية. الدفع داخل المنصة فقط. <a href="/policies/refunds">الاسترداد خلال 7 أيام</a> إن لم يعمل أو اختلف عن وصفه.</p>' : ""}
      </div>
    </header>
    <dl class="stats">
      <div><dt>التقييم</dt><dd>${stars}</dd></div>
      <div><dt>التنزيلات</dt><dd><span class="big">${compact(it.downloads)}</span></dd></div>
      <div><dt>الحجم</dt><dd><span class="big">${size(v.size)}</span></dd></div>
      <div><dt>${isBook ? "الصفحات" : "الإصدار"}</dt><dd><span class="big">${isBook ? (bk.pages ? ar(bk.pages) : t.pdf?.pages ? ar(t.pdf.pages) : "—") : esc(v.name || "—")}</span></dd></div>
      <div><dt>العمر</dt><dd><span class="big">${esc(it.age || "4+")}</span></dd></div>
    </dl>
    ${it.video ? `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(it.video)}" title="فيديو تعريفي" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ""}
    ${it.shots.length ? `<div class="shots" tabindex="0" aria-label="لقطات الشاشة">${it.shots.map((s, n) => `<img src="${esc(s)}" alt="لقطة ${n + 1}" loading="lazy">`).join("")}</div>` : ""}
    <section class="box"><h2>عن ${isBook ? "الكتاب" : type === "game" ? "اللعبة" : "التطبيق"}</h2><div class="desc">${para(it.description)}</div>
      ${isBook ? `<dl class="kv">${[["المؤلف", bk.author], ["الناشر", bk.publisher], ["سنة النشر", bk.year], ["الطبعة", bk.edition], ["ISBN", bk.isbn], ["اللغة", bk.language], ["مصدر النص", bk.source]].filter(([, x]) => x).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>` : ""}
      ${!isBook ? `<ul class="disc">${[[d.ads, "يحتوي إعلانات", "بلا إعلانات"], [d.iap, "مشتريات داخل التطبيق", "بلا مشتريات داخلية"], [d.internet, "يحتاج إنترنت", "يعمل دون إنترنت"], [d.account, "يتطلب حساباً خارجياً", "بلا حساب خارجي"]].map(([on, a, b]) => `<li class="${on ? "y" : "n"}">${on ? a : b}</li>`).join("")}</ul>` : ""}
    </section>
    ${v.notes ? `<section class="box"><h2>ما الجديد</h2><p class="muted">${esc(v.name || "")} • ${date(v.publishedAt)}</p><div class="desc">${para(v.notes)}</div></section>` : ""}

    <section class="box trust" id="trust" aria-labelledby="trust-h">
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
    </section>

    <section class="box"><h2>معلومات</h2><dl class="kv">
      <div><dt>الناشر</dt><dd><a href="/store/${esc(it.store.slug)}">${esc(it.store.name)}</a></dd></div>
      <div><dt>الفئة</dt><dd><a href="/category/${esc(it.category)}">${esc(it.category_ar || "")}</a></dd></div>
      <div><dt>آخر تحديث</dt><dd>${date(v.publishedAt)}</dd></div>
      <div><dt>السعر</dt><dd>${money(it.price)}</dd></div>
    </dl>${it.history.length > 1 ? `<details><summary>سجل الإصدارات (${ar(it.history.length)})</summary><ul class="hist">${it.history.map((h) => `<li><b>${esc(h.version_name || "")}</b> — ${date(h.published_at)}${h.release_notes ? `<br><span class="muted">${esc(h.release_notes.slice(0, 200))}</span>` : ""}</li>`).join("")}</ul></details>` : ""}</section>

    <section class="box" id="reviews"><h2>التقييمات</h2>
      <p class="muted small">التقييم متاح فقط لمن نزّل العمل أو اشتراه فعلاً.</p>
      <div data-review-form></div>
      ${it.reviews.length ? `<ul class="reviews">${it.reviews.map((rv) => `<li><header><b>${esc(rv.name)}</b><span class="stars" aria-label="${rv.rating} من 5">${"★".repeat(rv.rating)}${"☆".repeat(5 - rv.rating)}</span><time>${date(rv.created_at)}</time></header>${rv.body ? `<p>${esc(rv.body)}</p>` : ""}</li>`).join("")}</ul>` : '<p class="muted">لا تقييمات بعد.</p>'}
    </section>
    <p class="report-line"><button class="link" data-report="item" data-target="${esc(it.id)}">${ICON.flag} إبلاغ عن هذا العمل</button> · <button class="link" data-report="copyright" data-target="${esc(it.id)}">هذا العمل ينتهك حقوقي</button></p>
  </article>
  ${rail("أعمال مشابهة", similar, `/category/${it.category}`)}`;
  const jsonld = isBook
    ? { "@context": "https://schema.org", "@type": "Book", name: it.title, author: bk.author ? { "@type": "Person", name: bk.author } : undefined, publisher: it.store.name, isbn: bk.isbn || undefined, image: it.icon ? c.url.origin + it.icon : undefined, offers: { "@type": "Offer", price: it.price, priceCurrency: "SDG" }, ...(it.rating ? { aggregateRating: { "@type": "AggregateRating", ratingValue: it.rating, ratingCount: it.ratings } } : {}) }
    : { "@context": "https://schema.org", "@type": type === "game" ? "VideoGame" : "SoftwareApplication", name: it.title, operatingSystem: "Android", applicationCategory: type === "game" ? "GameApplication" : "Application", softwareVersion: v.name, fileSize: size(v.size), image: it.icon ? c.url.origin + it.icon : undefined, author: { "@type": "Organization", name: it.store.name }, offers: { "@type": "Offer", price: it.price, priceCurrency: "SDG" }, ...(it.rating ? { aggregateRating: { "@type": "AggregateRating", ratingValue: it.rating, ratingCount: it.ratings } } : {}) };
  return html(layout(c, { title: it.title, desc: it.summary || it.description.slice(0, 160), body, canonical: it.url, og: it.icon, jsonld, tab: Object.keys(TYPES).find((k) => TYPES[k] === type), page: "item", noindex: it.status !== "published" }));
}

async function storePage(c) {
  const p = await one(c.env, "SELECT * FROM publishers WHERE slug = ? AND status IN ('verified','pending','draft')", c.params.slug);
  if (!p || p.level < 2) throw notFound("المتجر غير موجود");
  const items = await listItems(c.env, { store: p.slug, limit: 60 });
  const tot = items.reduce((a, i) => a + (i.downloads || 0), 0);
  const body = `<section class="store-h">
    <div class="slogo">${p.logo_key ? `<img src="${esc(mediaUrl(p.logo_key))}" alt="">` : `<span class="ph">${esc(p.store_name.slice(0, 1))}</span>`}</div>
    <div><h1>${esc(p.store_name)} ${ICON.verified}</h1><p class="vline">ناشر موثّق الهوية منذ ${date(p.verified_at)}${p.level >= 3 ? " • بائع موثّق مالياً" : ""}${p.country ? ` • ${esc(p.country)}` : ""}</p>
    ${p.bio ? `<p>${esc(p.bio)}</p>` : ""}${p.website ? `<p><a href="${esc(p.website)}" rel="nofollow noopener" target="_blank">${esc(p.website.replace(/^https:\/\//, ""))}</a></p>` : ""}
    <dl class="mini"><div><dt>الأعمال</dt><dd>${ar(items.length)}</dd></div><div><dt>التنزيلات</dt><dd>${compact(tot)}</dd></div></dl>
    <button class="link" data-report="store" data-target="${esc(p.user_id)}">${ICON.flag} إبلاغ عن المتجر</button></div></section>
    ${items.length ? `<div class="grid">${items.map((i) => cardHtml(i)).join("")}</div>` : '<p class="empty">لا أعمال منشورة بعد.</p>'}`;
  return html(layout(c, { title: p.store_name, desc: p.bio || `أعمال ${p.store_name} على سوق بشرى`, body, canonical: `/store/${p.slug}`, og: mediaUrl(p.logo_key) }));
}

async function searchPage(c) {
  const q = (c.url.searchParams.get("q") || "").slice(0, 80);
  const type = TYPES[c.url.searchParams.get("in")] || null;
  const items = q ? await listItems(c.env, { q, type, sort: "top", limit: 60 }) : [];
  const body = `<header class="ph"><h1>${q ? `نتائج «${esc(q)}»` : "البحث"}</h1>
    <nav class="seg">${[["", "الكل"], ["apps", "تطبيقات"], ["games", "ألعاب"], ["books", "كتب"]].map(([k, t]) => `<a href="/search?q=${encodeURIComponent(q)}${k ? `&in=${k}` : ""}"${(c.url.searchParams.get("in") || "") === k ? ' aria-current="true"' : ""}>${t}</a>`).join("")}</nav></header>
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
  const urls = ["/", "/apps", "/games", "/books", "/transparency", "/help", "/about", "/contact", ...Object.keys(POLICIES).filter((k) => k !== "about").map((k) => `/policies/${k}`), ...Object.keys(HELP).map((k) => `/help/${k}`), ...cats.map((x) => `/category/${x.slug}`), ...stores.map((x) => `/store/${x.slug}`)];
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
  return src.trim().split(/\n{2,}/).map((b) => {
    if (b.startsWith("## ")) return `<h2>${inline(b.slice(3))}</h2>`;
    if (b.startsWith("### ")) return `<h3>${inline(b.slice(4))}</h3>`;
    if (/^- /.test(b)) return `<ul>${b.split("\n").map((l) => `<li>${inline(l.replace(/^- /, ""))}</li>`).join("")}</ul>`;
    if (/^\d+\. /.test(b)) return `<ol>${b.split("\n").map((l) => `<li>${inline(l.replace(/^\d+\. /, ""))}</li>`).join("")}</ol>`;
    if (b.startsWith("> ")) return `<p class="note">${inline(b.slice(2))}</p>`;
    return `<p>${inline(b).replace(/\n/g, "<br>")}</p>`;
  }).join("");
}
function androidName(sdk) {
  return { 21: "5", 22: "5.1", 23: "6", 24: "7", 25: "7.1", 26: "8", 27: "8.1", 28: "9", 29: "10", 30: "11", 31: "12", 32: "12L", 33: "13", 34: "14", 35: "15", 36: "16" }[sdk] || `API ${sdk}`;
}
