// Server-side HTML building blocks for the storefront.
import { esc } from "../lib/http.js";

export const ICON = {
  apps: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg>',
  games: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 8h12a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6L14 14h-4l-1 1.6A4 4 0 0 1 2 13v-1a4 4 0 0 1 4-4Z"/><path d="M7 10.5v3M5.5 12h3" stroke-linecap="round"/><circle cx="16" cy="11" r=".8"/><circle cx="18" cy="13" r=".8"/></svg>',
  books: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5" stroke-linecap="round"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  verified: '<svg viewBox="0 0 24 24" aria-hidden="true" class="vb"><path d="M12 1.8 14.6 4l3.4-.3.9 3.3 3 1.6-1.3 3.2 1.3 3.2-3 1.6-.9 3.3-3.4-.3L12 22.2 9.4 20l-3.4.3-.9-3.3-3-1.6L3.4 12 2.1 8.8l3-1.6.9-3.3 3.4.3L12 1.8Z"/><path d="m8 12 3 3 5-6" fill="none" stroke="#0b1226" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true" class="st"><path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9L12 2.5Z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4m0 0h11l-2 4 2 4H5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  dl: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 20h16" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
  key: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9m-3 3 3 3m-6 0 2 2" stroke-linecap="round"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true" class="hrt"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.6 4.5 7.2 4.5c2 0 3.5 1.1 4.8 2.8 1.3-1.7 2.8-2.8 4.8-2.8 3.6 0 5.8 3.5 4.5 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z" stroke-linejoin="round"/></svg>',
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Zm4 4a2 2 0 0 0 4 0" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  thumb: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H4V10h3Zm0 0 4-7c1.7 0 2.6 1.3 2.2 3L12.5 10H19a2 2 0 0 1 2 2.3l-1.2 6.6A2.5 2.5 0 0 1 17.3 21H7" stroke-linejoin="round"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 10.8 7.4-4.3M8.3 13.2l7.4 4.3"/></svg>',
  list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4V3Z" stroke-linejoin="round"/></svg>',
  gift: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13M12 8S10.5 3 8 4c-2 .8-.8 4 4 4Zm0 0s1.5-5 4-4c2 .8.8 4-4 4Z" stroke-linejoin="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7L8 5Z" stroke-linejoin="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke-linecap="round"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h15a1 1 0 0 1 1 1v11H5a1 1 0 0 1-1-1V7Zm0 0 2-3h11v3M16 13h2" stroke-linejoin="round"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 4 4H6l4-4-1-6Zm3 10v8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

export const ar = (n) => Number(n || 0).toLocaleString("ar-EG");
export const money = (n) => (n > 0 ? `${ar(n)} ج.س` : "مجاني");
export function size(bytes) {
  if (!bytes) return "—";
  const mb = bytes / 1048576;
  return mb >= 1 ? `${ar(Math.round(mb * 10) / 10)} م.ب` : `${ar(Math.round(bytes / 1024))} ك.ب`;
}
export function date(ms) {
  return ms ? new Date(ms).toLocaleDateString("ar-EG", { year: "numeric", month: "long", day: "numeric", timeZone: "Africa/Khartoum" }) : "—";
}
export function compact(n) {
  n = Number(n || 0);
  if (n >= 1e6) return `${ar(Math.round(n / 1e5) / 10)} مليون`;
  if (n >= 1e3) return `${ar(Math.round(n / 100) / 10)} ألف`;
  return ar(n);
}
export const RISK = { green: ["ok", "فحص أمان: سليم"], yellow: ["warn", "فحص أمان: سليم مع ملاحظات"], red: ["bad", "قيد الفحص"] };

export function cardHtml(it, { wide = false } = {}) {
  const meta = [];
  if (it.rating) meta.push(`<span class="rt">${ICON.star}${ar(it.rating)}</span>`);
  else if (it.isNew) meta.push('<span class="new">جديد</span>');
  if (it.size) meta.push(`<span>${size(it.size)}</span>`);
  return `<a class="card${wide ? " wide" : ""} t-${it.type}" href="${esc(it.url)}">
    <span class="ic">${it.icon ? `<img src="${esc(it.icon)}" alt="" loading="lazy" decoding="async">` : `<span class="ph">${esc(it.title.slice(0, 1))}</span>`}</span>
    <span class="cb"><b class="ti">${esc(it.title)}</b>
      <span class="pb">${esc(it.store.name)}${it.store.verified ? ICON.verified : ""}</span>
      <span class="mt">${meta.join("")}<span class="pr${it.price ? "" : " free"}">${money(it.price)}</span></span>
    </span></a>`;
}

export function rail(title, items, more, sub = "") {
  if (!items.length) return "";
  return `<section class="rail"><header><div><h2>${esc(title)}</h2>${sub ? `<p class="rsub">${esc(sub)}</p>` : ""}</div>${more ? `<a class="more" href="${esc(more)}" aria-label="عرض الكل">عرض الكل <span aria-hidden="true">‹</span></a>` : ""}</header>
    <div class="row">${items.map((i) => gcard(i)).join("")}</div></section>`;
}

// Store card (Galaxy Store style): icon, name, publisher, price or a round get button.
export function gcard(it) {
  return `<a class="gcard t-${it.type}" href="${esc(it.url)}">
    <span class="gic">${it.icon ? `<img src="${esc(it.icon)}" alt="" loading="lazy" decoding="async">` : `<span class="ph">${esc(it.title.slice(0, 1))}</span>`}</span>
    <b class="ti">${esc(it.title)}</b>
    <span class="pb">${it.sponsored ? '<span class="adtag">إعلان</span>' : ""}${esc(it.store.name)}</span>
    <span class="gfoot">${it.external ? `<span class="playtag">${ICON.play}Google Play</span>` : it.soon ? `<span class="soon">قريباً</span>${it.preregs ? `<span class="sz">${compact(it.preregs)} مسجّل</span>` : ""}` : it.rating ? `<span class="rt">${ICON.star}${ar(it.rating)}</span>` : it.isNew ? '<span class="new">جديد</span>' : `<span class="sz">${size(it.size)}</span>`}
      ${it.soon || it.external ? "" : it.price ? `<span class="gprice">${money(it.price)}</span>` : `<span class="gget" aria-label="تنزيل مجاني">${ICON.dl}</span>`}</span></a>`;
}

// Ranked row (Top charts): rank, icon, name, publisher · category, rating, action pill.
export function rankRow(it, n) {
  return `<a class="rrow${it.sponsored ? " spons" : ""}" href="${esc(it.url)}"><span class="rk">${n ? ar(n) : ""}</span>
    <span class="ric">${it.icon ? `<img src="${esc(it.icon)}" alt="" loading="lazy">` : `<span class="ph">${esc(it.title.slice(0, 1))}</span>`}</span>
    <span class="rtx"><b class="ti">${esc(it.title)}</b><span class="pb">${it.sponsored ? '<span class="adtag">إعلان</span>' : ""}${esc(it.store.name)}${it.store.verified ? ICON.verified : ""}</span>
      <span class="rmeta">${it.rating ? `<span class="rt">${ICON.star}${ar(it.rating)}</span>` : ""}<span>${esc(it.category_ar || "")}</span>${it.size ? `<span>${size(it.size)}</span>` : ""}</span></span>
    <span class="rbtn${it.price ? " paid" : ""}${it.external ? " play" : ""}">${it.external ? "Google Play" : it.price ? money(it.price) : "تنزيل"}</span></a>`;
}

// Pill tabs under the header (Galaxy Store "Featured | Top charts").
export function ptabs(cur) {
  const tabs = [["home", "/", "مميزة"], ["top", "/top", "الأكثر تحميلاً"], ["apps", "/apps", "التطبيقات"], ["games", "/games", "الألعاب"], ["books", "/books", "الكتب"], ["cats", "/categories", "الفئات"]];
  return `<nav class="ptabs" aria-label="أقسام السوق">${tabs.map(([k, h, t]) => `<a href="${h}"${k === cur ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;
}

// Banner carousel with a "1/5" counter.
export function bannerCarousel(slides) {
  if (!slides.length) return "";
  return `<section class="banners" aria-roledescription="carousel" aria-label="مميزة"><div class="btrack" tabindex="0">${slides.map((s, i) => s.html ? `<div class="bslide brand" role="group" aria-label="${i + 1} / ${slides.length}">${s.html}</div>` : `
    <a class="bslide" href="${esc(s.url)}" role="group" aria-label="${i + 1} / ${slides.length}">
      ${s.shot ? `<span class="bbg" style="background-image:url('${esc(s.shot)}')"></span>` : ""}
      <span class="bshade"></span>
      ${s.shot ? `<span class="bphone"><img src="${esc(s.shot)}" alt="" loading="${i ? "lazy" : "eager"}"></span>` : ""}
      <span class="btext"><span class="blabel">${s.sponsored ? '<span class="adtag">إعلان</span>' : ""}${s.price ? money(s.price) : s.type === "game" ? "لعبة مميزة" : s.type === "book" ? "كتاب مميز" : "تطبيق مميز"}</span>
        <span class="bt"><span class="bic">${s.icon ? `<img src="${esc(s.icon)}" alt="">` : ""}</span><b>${esc(s.title)}</b></span>
        ${s.summary ? `<span class="bsum">${esc(s.summary)}</span>` : ""}
        <span class="bcta">${s.price ? "عرض" : "تنزيل مجاني"}</span></span></a>`).join("")}</div>
    <span class="bcount" aria-live="polite"><b>${ar(1)}</b>/${ar(slides.length)}</span></section>`;
}

export const SPLASH = `<div class="splash" aria-hidden="true"><i class="s-circle"></i><i class="s-ring"></i><i class="s-dot"></i>
  <div class="s-logo"><img src="/assets/brand/mark-192.png" alt=""></div>
  <div class="s-title"><b>سوق بشرى الرقمي</b><span>تطبيقات وألعاب وكتب موثوقة</span></div>
  <div class="s-dots"><i></i><i></i><i></i></div>
  <div class="s-credit"><img src="/assets/brand/mark-96.webp" alt="">تصميم وتطوير: البشرى للتكنولوجيا</div></div>`;

export function layout(c, { title, desc, body, canonical, og, jsonld, tab, noindex, page }) {
  const origin = c.url.origin;
  const full = title ? `${title} — سوق بشرى الرقمي` : "سوق بشرى الرقمي — تطبيقات وألعاب وكتب موثوقة";
  const d = desc || "تطبيقات وألعاب وكتب عربية وسودانية، من ناشرين موثّقي الهوية، مفحوصة قبل النشر، وبأسعار واضحة.";
  const tabs = [["apps", "/apps", "التطبيقات", ICON.apps], ["games", "/games", "الألعاب", ICON.games], ["books", "/books", "الكتب", ICON.books], ["account", "/account", "حسابي", ICON.user]];
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(full)}</title><meta name="description" content="${esc(d)}">
${canonical ? `<link rel="canonical" href="${esc(origin + canonical)}"><link rel="alternate" hreflang="ar" href="${esc(origin + canonical)}"><link rel="alternate" hreflang="en" href="${esc(origin + canonical + (canonical.includes("?") ? "&" : "?") + "lang=en")}"><link rel="alternate" hreflang="x-default" href="${esc(origin + canonical)}">` : ""}${noindex || c.env.NOINDEX ? '<meta name="robots" content="noindex">' : ""}
<meta property="og:title" content="${esc(title || "سوق بشرى الرقمي")}"><meta property="og:description" content="${esc(d)}">
<meta property="og:image" content="${esc(og ? (og.startsWith("http") ? og : origin + og) : origin + "/assets/brand/og.jpg")}"><meta property="og:image:alt" content="${esc(title || "سوق بشرى الرقمي")}"><meta property="og:site_name" content="سوق بشرى الرقمي"><meta property="og:type" content="website"><meta property="og:locale" content="ar_AR"><meta property="og:locale:alternate" content="en_US">${canonical ? `<meta property="og:url" content="${esc(origin + canonical)}">` : ""}<meta name="twitter:image" content="${esc(og ? (og.startsWith("http") ? og : origin + og) : origin + "/assets/brand/og.jpg")}">
<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#f6f1e8" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0a1124" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/assets/brand/mark-96.webp"><link rel="apple-touch-icon" href="/assets/brand/mark-192.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/assets/fonts/ibm-plex-sans-arabic-400-arabic.woff2" as="font" type="font/woff2" crossorigin>
<script src="/assets/boot.js"></script>
<link rel="stylesheet" href="/assets/market.css"><link rel="stylesheet" href="/assets/glass.css"><link rel="stylesheet" href="/assets/motion.css"><link rel="stylesheet" href="/assets/store.css">
${(Array.isArray(jsonld) ? jsonld : jsonld ? [jsonld] : []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("")}
</head><body data-page="${esc(page || "")}">
${SPLASH}
<a class="skip" href="#main">تخطَّ إلى المحتوى</a>
<header class="top"><div class="wrap">
  <span class="hbtns"><button class="hbtn" type="button" data-lang-toggle aria-label="English / العربية">EN</button><button class="hbtn" type="button" data-theme-cycle aria-label="المظهر: نهاري أو ليلي"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg></button></span>
  <a class="brand" href="/" aria-label="سوق بشرى الرقمي"><img src="/assets/brand/mark-96.webp" alt="" width="34" height="34"><span><b>سوق بشرى</b><small>الرقمي</small></span></a>
  <form class="search" action="/search" role="search"><label class="sr" for="q">بحث</label>${ICON.search}<input id="q" name="q" type="search" placeholder="ابحث عن تطبيق، لعبة أو كتاب…" value="${esc(c.url.searchParams.get("q") || "")}" autocomplete="off" enterkeyhint="search"></form>
  <nav class="topnav">${tabs.slice(0, 3).map(([k, h, t]) => `<a href="${h}"${tab === k ? ' aria-current="page"' : ""}>${t}</a>`).join("")}<a class="pub" href="/publisher">انشر عملك</a><a class="acct" href="/account" data-acct>${ICON.user}<span>حسابي</span></a></nav>
</div></header>
<main id="main" class="wrap">${c.user && c.user.kids_age ? `<p class="kidsbar">${ICON.shield} وضع الأطفال مفعّل: نعرض ما يناسب ${esc(c.user.kids_age)} فقط • <a href="/account/kids">الإعدادات</a></p>` : ""}${body}</main>
<footer class="foot"><div class="wrap">
  <div class="fbrand"><img src="/assets/brand/mark-96.webp" alt="" width="40" height="40"><div><b>سوق بشرى الرقمي</b><p>منصة من <a href="https://albushra.app">البشرى للتكنولوجيا</a>. كل ناشر موثّق الهوية، وكل عمل مفحوص قبل النشر.</p></div></div>
  <nav aria-label="روابط"><div><h3>السوق</h3><a href="/apps">التطبيقات</a><a href="/games">الألعاب</a><a href="/books">الكتب</a><a href="/transparency">تقرير الشفافية</a><a href="/android">تطبيق أندرويد</a></div>
  <div><h3>للناشرين</h3><a href="/publisher">لوحة الناشر</a><a href="/help/publish-app">نشر تطبيق</a><a href="/help/publish-book">نشر كتاب</a><a href="/policies/publisher">اتفاقية الناشر</a></div>
  <div><h3>المساعدة</h3><a href="/help">مركز المساعدة</a><a href="/contact">تواصل معنا</a><a href="/policies/refunds">الاسترداد</a><a href="/help/security">الإبلاغ عن ثغرة</a></div>
  <div><h3>السياسات</h3><a href="/policies/terms">شروط الاستخدام</a><a href="/policies/privacy">الخصوصية</a><a href="/policies/content">سياسة المحتوى</a><a href="/policies/copyright">الملكية الفكرية</a></div></nav>
  <p><button class="theme-btn" data-theme-toggle type="button">المظهر: تلقائي</button></p>
  <p class="legal">© ${new Date().getFullYear()} البشرى للتكنولوجيا • الأسعار بالجنيه السوداني وتظهر كاملة قبل الدفع • لا نبيع بياناتك.</p>
</div></footer>
<nav class="tabbar" aria-label="الأقسام">${[tabs[0], tabs[1], ["home", "/", "الرئيسية", null], tabs[2], tabs[3]].map(([k, h, t, i]) => k === "home"
    ? `<a class="mid" href="/"${tab === "home" ? ' aria-current="page"' : ""}><span class="orb"><img src="/assets/brand/mark-96.webp" alt="" width="38" height="38"></span><span>${t}</span></a>`
    : `<a href="${h}"${tab === k ? ' aria-current="page"' : ""}>${i}<span>${t}</span></a>`).join("")}</nav>
<div id="toast" role="status" aria-live="polite"></div>
<script src="/assets/i18n/client.js" type="module"></script>
<script src="/assets/market.js" type="module"></script>${page === "reader" || page === "offline" ? '\n<script src="/assets/reader.js" type="module"></script>' : ""}
</body></html>`;
}
