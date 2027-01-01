/* "More" tab: the profile card (opens About), everything that isn't a main tab, and the app section. */
import { isPro } from "../store.js";
const A = window.APP, I = window.ICONS, S = window.SITE;
const { esc, L, $ } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);
export const APP_VERSION = "2.1.0";
export const PLAY_URL = "https://play.google.com/store/apps/details?id=com.aladeen35.qualitytools";
export const SITE_URL = "https://aladeen35.github.io/test/alaeldeen/";

export const mRow = (href, icon, title, sub, o = {}) => {
  const tag = href ? "a" : "button";
  const attrs = href ? `href="${href}"${o.ext ? ' target="_blank" rel="noopener"' : ""}` : `type="button"${o.id ? ` id="${o.id}"` : ""}`;
  return `<${tag} class="m-r ${o.cls || ""}" ${attrs}><span class="m-ic ${o.ic || ""}">${I[icon] || I.globe}</span><span class="m-rt"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span>${o.ext ? I.external : `<svg class="m-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>`}</${tag}>`;
};
export const mSection = (title, rows) => `<section class="m-section">${title ? `<h2>${esc(title)}</h2>` : ""}<div class="m-rows">${rows}</div></section>`;

export function shareApp() {
  const n = window.TOOLS ? window.TOOLS.list.length : 37;
  const text = W(`أدوات الجودة وسلامة الغذاء — ${n} أداة عملية وقاموس ومكتبة، من م. علاء الدين عمر`, `Food quality & safety tools — ${n} practical tools, a dictionary and a library, by Eng. Alaeldeen Omer`);
  if (navigator.share) navigator.share({ title: W("أدوات الجودة", "Quality Tools"), text, url: PLAY_URL }).catch(() => {});
  else { navigator.clipboard && navigator.clipboard.writeText(text + " " + PLAY_URL); A.toast(W("نُسخ الرابط", "Link copied")); }
}

A.pages.more = () => {
  const pr = S.profile;
  return {
    title: W("المزيد", "More"),
    html: `<section class="sec m-more"><div class="wrap">
      <a class="card m-me" href="#/about"><img src="assets/headshot.webp" alt="" width="68" height="68"><span><b>${esc(L(pr.name))}</b><small>${esc(L(pr.title))}</small><span class="more">${esc(W("عني والسيرة الذاتية", "About me & CV"))}${I.arrow}</span></span></a>
      ${mSection("Pro", [
        mRow("#/pro", "trophy", isPro() ? W("لديك Pro", "You have Pro") : W("الترقية والحزم", "Upgrade & packs"), W("المشتريات واستعادتها", "Purchases and restore")),
        mRow("#/monthly", "chart", W("التقرير الشهري", "Monthly report"), isPro() ? "" : "Pro", { ic: "cat-plans" }),
        mRow("#/brand", "tag", W("هوية التقارير", "Report identity"), isPro() ? W("شعارك واسم منشأتك", "Your logo and company name") : "Pro", { ic: "cat-logs" }),
      ].join(""))}
      ${mSection(W("تعلّم واقرأ", "Learn & read"), [
        mRow("#/knowledge", "stack", W("مركز المعرفة", "Knowledge center"), W("مقالات وأدلة عملية وأسئلة شائعة", "Articles, practical guides and FAQs"), { ic: "cat-logs" }),
        mRow("#/news", "globe", W("أخبار الجودة والغذاء", "Quality & food news"), W("عالمية وعربية، تُحدّث تلقائيًا", "Global and Arabic, updated automatically"), { ic: "cat-calc" }),
        mRow("#/books", "book", W("مؤلفاتي", "My books"), W("الذهب المسلوب وعودة عهد الممالك", "Stolen Gold and The Return of the Kingdoms")),
        mRow("#/assistant", "lamp", W("مساعد الجودة الذكي", "Quality AI assistant"), W("أسئلة الجودة والسلامة والتغذية", "Quality, safety and nutrition questions"), { ic: "cat-plans" }),
        mRow("#/community", "user", W("مجتمع مصباح الجودة", "Quality Lamp community"), W("مقالات وتجارب المختصين", "Practitioners' posts"), { ic: "cat-logs" }),
      ].join(""))}
      ${mSection(W("تواصل", "Connect"), [
        mRow("#/projects", "trophy", W("المشاريع والإنجازات", "Projects & achievements")),
        mRow("#/contact", "mail", W("تواصل معي", "Contact me"), pr.email),
        mRow("#/links", "globe", W("كل الروابط", "All links"), W("لينكدإن، يوتيوب، واتساب وغيرها", "LinkedIn, YouTube, WhatsApp and more")),
      ].join(""))}
      ${mSection(W("التطبيق", "App"), [
        mRow("#/settings", "gear", W("الإعدادات", "Settings"), W("المظهر وحجم الخط واللغة والنسخ الاحتياطي", "Appearance, text size, language, backup")),
        mRow("", "share", W("شارك التطبيق", "Share the app"), "", { id: "mShare" }),
        mRow(PLAY_URL, "star", W("قيّم التطبيق", "Rate the app"), W("على Google Play", "on Google Play"), { ext: true }),
        mRow("#/privacy", "shield", W("سياسة الخصوصية", "Privacy policy")),
        mRow(SITE_URL + "delete-account.html", "x", W("طلب حذف الحساب", "Request account deletion"), W("لمن سجّل في المجتمع", "For community members"), { ext: true }),
        mRow(SITE_URL, "globe", W("الموقع الإلكتروني", "Website"), "aladeen35.github.io", { ext: true }),
      ].join(""))}
      <p class="m-ver"><img src="assets/ab-logo.svg" alt="" width="46" height="36">${esc(W("أدوات الجودة", "Quality Tools"))} · v${APP_VERSION}<br>${esc(W("من إنتاج البشري للتكنولوجيا", "Made by Al-Bushra Technology"))}</p>
    </div></section>`,
    after() { $("#mShare").addEventListener("click", shareApp); },
  };
};
