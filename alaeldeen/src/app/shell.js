/* App shell (Android build only): compact top bar with a profile button, bottom tab bar,
   and a "More" page that holds everything that isn't a main tab. The tools hub is home. */
const A = window.APP, I = window.ICONS, S = window.SITE;
const { esc, $, $$ } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);
export const APP_VERSION = "1.0.1";
const SITE_URL = "https://aladeen35.github.io/test/alaeldeen/";

const TABS = [
  ["tools", "#/", "tools", () => W("الأدوات", "Tools")],
  ["lamp", "#/lamp", "lamp", () => W("مصباح الجودة", "Quality Lamp")],
  ["dictionary", "#/dictionary", "book", () => W("القاموس", "Dictionary")],
  ["library", "#/library", "shelf", () => W("المكتبة", "Library")],
  ["more", "#/more", "menu", () => W("المزيد", "More")],
];
// routes that light up each tab
const TAB_OF = { "": "tools", tools: "tools", lamp: "lamp", dictionary: "dictionary", library: "library", books: "library" };

function chrome() {
  const lang = A.lang;
  $("#hdr").innerHTML = `<div class="wrap ab-top">
    <button type="button" class="icon-btn ab-back" id="abBack" aria-label="${esc(W("رجوع", "Back"))}">${I.back}</button>
    <a class="ab-me" href="#/about" aria-label="${esc(W("عني — م. علاء الدين عمر", "About — Eng. Alaeldeen Omer"))}"><img src="assets/headshot.webp" alt="" width="40" height="40"></a>
    <a class="ab-title" href="#/"><b>${esc(W("أدوات الجودة", "Quality Tools"))}</b><small>${esc(W("م. علاء الدين عمر", "Eng. Alaeldeen Omer"))}</small></a>
    <div class="hdr-act">
      <button class="icon-btn" id="openSearch" aria-label="${esc(A.t("search"))}">${I.search}</button>
      <div class="lang" role="group" aria-label="Language"><button data-lang="ar" aria-pressed="${lang === "ar"}" lang="ar">ع</button><button data-lang="en" aria-pressed="${lang === "en"}" lang="en">EN</button></div>
    </div></div>`;
  $("#abBack").addEventListener("click", () => (history.length > 1 ? history.back() : (location.hash = "#/")));
  let bar = document.getElementById("tabbar");
  if (!bar) { bar = document.createElement("nav"); bar.id = "tabbar"; bar.className = "tabbar"; document.body.appendChild(bar); }
  bar.setAttribute("aria-label", W("التنقل الرئيسي", "Main navigation"));
  bar.innerHTML = TABS.map(([k, h, ic, l]) => `<a href="${h}" data-tab="${k}">${I[ic]}<span>${esc(l())}</span></a>`).join("");
}

function nav(route) {
  const k = TAB_OF[route] ?? "more";
  $$("#tabbar [data-tab]").forEach((a) => { const on = a.dataset.tab === k; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  document.documentElement.classList.toggle("app-sub", parts.length > 1 || (!!route && !(route in TAB_OF) && route !== "more"));
}

const row = (href, icon, title, sub, ext) => `<a class="mr-row" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ""}><span class="ic">${I[icon] || I.globe}</span><span class="mr-tx"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>${ext ? I.external : I.arrow}</a>`;

const morePage = () => {
  const pr = S.profile;
  return {
    title: W("المزيد", "More"),
    html: `<section class="sec app-more"><div class="wrap">
      <a class="mr-me card hover" href="#/about"><img src="assets/headshot.webp" alt="" width="64" height="64"><span><b>${esc(A.L(pr.name))}</b><small>${esc(A.L(pr.title))}</small><span class="more">${esc(W("عني والسيرة الذاتية", "About me & CV"))} ${I.arrow}</span></span></a>
      <h2 class="mr-h">${esc(W("تعلّم واقرأ", "Learn & read"))}</h2>
      <div class="mr-list">
        ${row("#/knowledge", "stack", W("مركز المعرفة", "Knowledge center"), W("مقالات وأدلة عملية", "Articles and practical guides"))}
        ${row("#/news", "globe", W("أخبار الجودة والغذاء", "Quality & food news"), W("تُحدّث كل 6 ساعات", "Updated every 6 hours"))}
        ${row("#/books", "book", W("مؤلفاتي", "My books"), W("الذهب المسلوب وغيره", "Stolen Gold and more"))}
        ${row("#/assistant", "lamp", W("مساعد الجودة الذكي", "Quality AI assistant"), W("أسئلة الجودة والسلامة والتغذية", "Quality, safety and nutrition questions"))}
        ${row("#/community", "user", W("مجتمع مصباح الجودة", "Quality Lamp community"), W("مقالات وتجارب المختصين", "Practitioners' posts"))}
      </div>
      <h2 class="mr-h">${esc(W("تواصل", "Connect"))}</h2>
      <div class="mr-list">
        ${row("#/projects", "trophy", W("المشاريع والإنجازات", "Projects & achievements"))}
        ${row("#/contact", "mail", W("تواصل معي", "Contact me"))}
        ${row("#/links", "globe", W("كل الروابط", "All links"))}
      </div>
      <h2 class="mr-h">${esc(W("التطبيق", "App"))}</h2>
      <div class="mr-list">
        <button type="button" class="mr-row" id="mrShare"><span class="ic">${I.share}</span><span class="mr-tx"><b>${esc(W("شارك التطبيق", "Share the app"))}</b></span>${I.arrow}</button>
        ${row("#/privacy", "shield", W("سياسة الخصوصية", "Privacy policy"))}
        ${row(SITE_URL + "delete-account.html", "x", W("طلب حذف الحساب", "Request account deletion"), W("لمن سجّل في المجتمع", "For community members"), true)}
        ${row(SITE_URL, "globe", W("الموقع الإلكتروني", "Website"), "aladeen35.github.io", true)}
      </div>
      <p class="mr-ver">${esc(W("أدوات الجودة", "Quality Tools"))} · v${APP_VERSION}<br>${esc(W("من إنتاج البشري للتكنولوجيا", "Made by Al-Bushra Technology"))}</p>
    </div></section>`,
    after() {
      $("#mrShare").addEventListener("click", () => {
        const n = window.TOOLS ? window.TOOLS.list.length : 37;
        const text = W(`أدوات الجودة وسلامة الغذاء — ${n} أداة عملية وقاموس ومكتبة، من م. علاء الدين عمر`, `Food quality & safety tools — ${n} practical tools, a dictionary and a library, by Eng. Alaeldeen Omer`);
        const url = "https://play.google.com/store/apps/details?id=com.aladeen35.qualitytools";
        if (navigator.share) navigator.share({ title: W("أدوات الجودة", "Quality Tools"), text, url }).catch(() => {});
        else { navigator.clipboard && navigator.clipboard.writeText(text + " " + url); A.toast(W("نُسخ الرابط", "Link copied")); }
      });
    },
  };
};

// storage wording: in the app data stays "on your device", not "in your browser"
const DEVICE = [[/في متصفحك/g, "على جهازك"], [/متصفحك/g, "جهازك"], [/in your browser/gi, "on your device"], [/your browser's/gi, "your device's"]];
const swapWords = (o) => Object.keys(o).forEach((k) => { if (typeof o[k] === "string") DEVICE.forEach(([re, to]) => (o[k] = o[k].replace(re, to))); else if (o[k] && typeof o[k] === "object") swapWords(o[k]); });
if (window.APP_MODE) { if (window.I18N) swapWords(window.I18N); if ("scrollRestoration" in history) history.scrollRestoration = "manual"; A.onChrome = chrome; A.onNav = nav; A.pages.more = morePage; }
