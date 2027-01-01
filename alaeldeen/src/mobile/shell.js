/* App shell (Android app): top app bar, bottom navigation, screen transitions, typing mode,
   a light motion layer instead of the website's cinematic engine, and the app's page header. */
const A = window.APP, I = window.ICONS;
const { esc, $, $$ } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);
const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- routes ---------- */
const ROOTS = { "": "tools", tools: "tools", lamp: "lamp", dictionary: "dictionary", library: "library", more: "more" };
const TABS = [
  ["tools", "#/", "tools", () => W("الأدوات", "Tools")],
  ["lamp", "#/lamp", "lamp", () => W("التعلّم", "Learn")],
  ["dictionary", "#/dictionary", "book", () => W("القاموس", "Dictionary")],
  ["library", "#/library", "shelf", () => W("المكتبة", "Library")],
  ["more", "#/more", "menu", () => W("المزيد", "More")],
];
const parts = (h) => String(h || "").replace(/^#\/?/, "").split("/").filter(Boolean);
export const isRoot = (h) => { const p = parts(h); return p.length === 0 || (p.length === 1 && p[0] in ROOTS); };

/* ---------- a light motion layer (no scroll-jacking, nothing that blurs text) ---------- */
window.MOTION = {
  apply() {},
  scrollTo(target, smooth) {
    if (target === 0) window.scrollTo(0, 0);
    else if (target) {
      const top = target.getBoundingClientRect().top + window.scrollY - ($(".hdr") ? $(".hdr").offsetHeight : 0) - 8;
      window.scrollTo({ top, behavior: smooth && !reduce() ? "smooth" : "auto" });
    }
  },
};

/* ---------- haptics (native only) ---------- */
let haptics = null;
A.haptic = (kind) => {
  if (!window.Capacitor || !window.Capacitor.isNativePlatform || !window.Capacitor.isNativePlatform()) return;
  (haptics || (haptics = import("@capacitor/haptics"))).then(({ Haptics, ImpactStyle, NotificationType }) => {
    if (kind === "success") Haptics.notification({ type: NotificationType.Success });
    else Haptics.impact({ style: kind === "medium" ? ImpactStyle.Medium : ImpactStyle.Light });
  }).catch(() => {});
};

/* ---------- the app's page header ---------- */
const groupOf = (x) => (window.TOOLS && window.TOOLS.groupOf ? window.TOOLS.groupOf(x) : "plans");
A.setPageHead((title, sub, cr, cls, extra = {}) => {
  const tool = cr && cr[0] && cr[0][1] === "#/tools" && window.TOOLS ? window.TOOLS.list.find((x) => A.L(x.t) === title) : null;
  if (tool) {
    return `<header class="ph m-ph-tool ${cls || ""}"><div class="wrap"><div class="m-tool-hero"><span class="m-ic cat-${groupOf(tool)}">${I[tool.icon] || I.tools}</span><div><h1 tabindex="-1">${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ""}</div></div>${extra.after || ""}</div></header>`;
  }
  return `<header class="ph ${cls || ""}"><div class="wrap">${extra.eyebrow ? `<span class="eyebrow">${esc(extra.eyebrow)}</span>` : ""}<h1 tabindex="-1">${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ""}${extra.after || ""}</div></header>`;
});

/* ---------- chrome ---------- */
const ROOT_TITLES = { tools: () => W("أدوات الجودة", "Quality Tools"), lamp: () => W("التعلّم", "Learn"), dictionary: () => W("قاموس الجودة", "Quality Dictionary"), library: () => W("المكتبة", "Library"), more: () => W("المزيد", "More") };

function appBar() {
  const h = location.hash, p = parts(h), root = isRoot(h), key = ROOTS[p[0] || ""];
  const title = root ? ROOT_TITLES[key || "tools"]() : (($("#app h1") || {}).textContent || "").trim();
  const sub = root && key === "tools" ? W("م. علاء الدين عمر", "Eng. Alaeldeen Omer") : "";
  const tool = p[0] === "tools" && p[1] && p[1] !== "c" && window.TOOLS ? window.TOOLS.list.find((x) => x.id === p[1]) : null;
  const fav = tool ? (A.store.get("toolFav", []) || []).includes(tool.id) : false;
  const lead = root
    ? `<a class="ab-lead" href="#/about" aria-label="${esc(W("عني — م. علاء الدين عمر", "About Eng. Alaeldeen Omer"))}"><span class="ab-me"><img src="assets/headshot.webp" alt="" width="40" height="40"></span></a>`
    : `<button type="button" class="ab-lead icon-btn ab-back" id="abBack" aria-label="${esc(W("رجوع", "Back"))}">${I.back}</button>`;
  const actions = tool
    ? `<button type="button" class="icon-btn" id="abFav" aria-pressed="${fav}" aria-label="${esc(fav ? W("إزالة من المفضلة", "Remove from favourites") : W("أضف للمفضلة", "Add to favourites"))}">${fav ? I.starF : I.star}</button>`
    : `<button type="button" class="icon-btn" id="openSearch" aria-label="${esc(A.t("search"))}">${I.search}</button>`;
  const settings = root && key === "more" ? `<a class="icon-btn" href="#/settings" aria-label="${esc(W("الإعدادات", "Settings"))}">${I.gear}</a>` : "";
  $("#hdr").innerHTML = `<div class="wrap ab">${lead}<div class="ab-title"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div><div class="ab-act">${actions}${settings}</div></div>`;
  const back = $("#abBack");
  if (back) back.addEventListener("click", () => (stack.length > 1 ? history.back() : (location.hash = "#/")));
  const fb = $("#abFav");
  if (fb) fb.addEventListener("click", () => {
    const f = A.store.get("toolFav", []), on = !f.includes(tool.id);
    A.store.set("toolFav", on ? [...f, tool.id] : f.filter((x) => x !== tool.id));
    A.toast(on ? W("أضيفت إلى المفضلة", "Added to favourites") : W("أزيلت من المفضلة", "Removed from favourites"));
    A.haptic("light"); appBar();
  });
}

function tabBar() {
  let bar = document.getElementById("tabbar");
  if (!bar) { bar = document.createElement("nav"); bar.id = "tabbar"; bar.className = "tabbar"; document.body.appendChild(bar); }
  bar.setAttribute("aria-label", W("التنقل الرئيسي", "Main navigation"));
  bar.innerHTML = TABS.map(([k, h, ic, l]) => `<a href="${h}" data-tab="${k}"><span class="ti">${I[ic]}</span><span>${esc(l())}</span></a>`).join("");
  bar.onclick = (e) => {
    const a = e.target.closest("[data-tab]"); if (!a) return;
    A.haptic("light");
    if (a.classList.contains("on") && isRoot(location.hash)) { e.preventDefault(); window.scrollTo({ top: 0, behavior: reduce() ? "auto" : "smooth" }); }
  };
}

function nav() {
  const h = location.hash, p = parts(h), root = isRoot(h);
  const key = root ? ROOTS[p[0] || ""] : ({ books: "library", about: "more", settings: "more", pro: "more" }[p[0]] || ROOTS[p[0]] || "more");
  $$("#tabbar [data-tab]").forEach((a) => { const on = a.dataset.tab === key; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  document.documentElement.classList.toggle("app-detail", !root);
  appBar();
}

/* ---------- navigation with transitions ---------- */
const stack = [location.hash || "#/"];
const scrolls = new Map();
let lastHash = location.hash || "#/";
A.navigate = (render) => {
  const h = location.hash || "#/";
  scrolls.set(lastHash, window.scrollY);
  let kind;
  if (stack.length > 1 && stack[stack.length - 2] === h) { stack.pop(); kind = "back"; } else { stack.push(h); kind = isRoot(h) && isRoot(lastHash) ? "tab" : "fwd"; }
  if (stack.length > 60) stack.splice(0, stack.length - 60);
  lastHash = h;
  const done = () => { if (kind === "back" && scrolls.has(h)) window.scrollTo(0, scrolls.get(h)); };
  const root = document.documentElement;
  if (!document.startViewTransition || reduce()) { render(); done(); return; }
  root.classList.toggle("vt-back", kind === "back"); root.classList.toggle("vt-tab", kind === "tab");
  const vt = document.startViewTransition(() => { render(); done(); });
  const end = () => root.classList.remove("vt-back", "vt-tab");
  vt.ready.catch(() => {}); // skipped (e.g. the keyboard resized the screen): the new screen is already there
  vt.finished.then(end, end);
};

/* ---------- typing mode: hide the bottom bar while the keyboard is up ---------- */
const typingEl = (el) => el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|range|color|file)$/.test(el.type)));
document.addEventListener("focusin", (e) => { if (typingEl(e.target)) document.documentElement.classList.add("typing"); });
document.addEventListener("focusout", () => setTimeout(() => { if (!typingEl(document.activeElement)) document.documentElement.classList.remove("typing"); }, 60));

/* ---------- raised app bar on scroll ---------- */
let raf = 0;
window.addEventListener("scroll", () => {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; const hd = $(".hdr"); if (hd) { hd.classList.toggle("raised", window.scrollY > 4); hd.classList.toggle("titled", window.scrollY > 64); } });
}, { passive: true });

if ("scrollRestoration" in history) history.scrollRestoration = "manual";
A.onChrome = () => { tabBar(); nav(); };
A.onNav = () => nav();
