/* App home = the tools hub (built for the phone): greeting, instant search, four categories,
   favourites, recently used and every tool grouped by category. Also the category screens. */
import { lockBadge, lockedPage } from "./pro.js";
import { isPro, lockOf } from "../store.js";
const A = window.APP, I = window.ICONS, T = window.TOOLS;
const { esc, L, $, $$, store } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);

const CAT_ICON = { practical: "tag", logs: "clip", plans: "shield", calc: "calc" };
const groups = () => T.groups;
const groupOf = (x) => T.groupOf(x);
const favs = () => store.get("toolFav", []) || [];
const recents = () => (store.get("toolRecent", []) || []).filter((id) => T.list.some((x) => x.id === id));
const hay = (x) => A.norm([L(x.t), L(x.d), x.t.en, x.t.ar, x.id].join(" "));
const recCount = (x) => { const v = store.get("tool:" + x.id, null); return Array.isArray(v) ? v.length : 0; };

const row = (x) => { const f = favs().includes(x.id), n = recCount(x); return `<article class="m-tool" data-tool="${x.id}" data-g="${groupOf(x)}">
    <a class="m-tool-link" href="#/tools/${x.id}"><span class="m-ic cat-${groupOf(x)}">${I[x.icon] || I.tools}</span>
      <span class="m-tx"><b>${esc(L(x.t))}</b><small>${esc(L(x.d))}</small>${lockBadge(x.id)}${n ? `<span class="m-badge">${n} ${esc(W("سجل", n === 1 ? "record" : "records"))}</span>` : ""}</span></a>
    <button type="button" class="m-fav" data-fav="${x.id}" aria-pressed="${f}" aria-label="${esc(f ? W("إزالة من المفضلة", "Remove from favourites") : W("أضف للمفضلة", "Add to favourites"))}">${f ? I.starF : I.star}</button>
  </article>`; };
const tile = (x) => `<a class="m-tile" href="#/tools/${x.id}"><span class="m-ic cat-${groupOf(x)}">${I[x.icon] || I.tools}</span><b>${esc(L(x.t))}</b>${lockBadge(x.id)}</a>`;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? W("صباح الخير", "Good morning") : h < 17 ? W("طاب يومك", "Good afternoon") : W("مساء الخير", "Good evening");
}

function wireRows(root, redraw) {
  root.addEventListener("click", (e) => {
    const b = e.target.closest(".m-fav"); if (!b) return;
    const id = b.dataset.fav, f = favs(), on = !f.includes(id);
    store.set("toolFav", on ? [...f, id] : f.filter((x) => x !== id));
    A.toast(on ? W("أضيفت إلى المفضلة", "Added to favourites") : W("أزيلت من المفضلة", "Removed from favourites"));
    A.haptic("light");
    $$(`.m-fav[data-fav="${id}"]`, root).forEach((x) => { x.setAttribute("aria-pressed", on); x.innerHTML = on ? I.starF : I.star; });
    redraw && redraw();
  });
}

function home() {
  const welcome = !store.get("appWelcomed", false);
  const cats = groups().map(([k, n]) => { const c = T.list.filter((x) => groupOf(x) === k).length; return `<a class="m-cat cat-${k}" href="#/tools/c/${k}"><span class="m-ic cat-${k}">${I[CAT_ICON[k]]}</span><b>${esc(L(n))}</b><small>${c} ${esc(W("أداة", c === 1 ? "tool" : "tools"))}</small></a>`; }).join("");
  return {
    title: W("أدوات الجودة", "Quality Tools"),
    html: `<section class="m-home"><div class="wrap">
      <div class="mh-hello"><p>${esc(greeting())}</p><h1 tabindex="-1">${esc(W("ماذا ستنجز اليوم؟", "What will you get done today?"))}</h1></div>
      <div class="searchbar mh-search">${I.search}<input type="search" id="hq" placeholder="${esc(W(`ابحث بين ${T.list.length} أداة…`, `Search ${T.list.length} tools…`))}" aria-label="${esc(W("بحث في الأدوات", "Search tools"))}" autocomplete="off" enterkeyhint="search"></div>
      <div id="hRes" class="m-list" hidden></div>
      <div id="hMain">
        ${welcome ? `<div class="m-welcome card"><div class="mw-top"><img src="assets/ab-logo.svg" alt="" width="54" height="42"><div><b>${esc(W("أهلًا بك في أدوات الجودة", "Welcome to Quality Tools"))}</b><p>${esc(W(`${T.list.filter((x) => !lockOf(x.id)).length} أداة مفتوحة تعمل على جهازك حتى بدون إنترنت. احفظ سجلاتك، واطبعها PDF، وثبّت أدواتك المفضلة بالنجمة.`, `${T.list.filter((x) => !lockOf(x.id)).length} unlocked tools that run on your device, even offline. Save records, print them as PDF, and pin favourites with the star.`))}</p></div></div>
          <div class="row"><a class="btn btn-ghost btn-sm" href="#/settings">${I.gear}<span>${esc(W("الوضع الفاتح وحجم الخط", "Light mode & text size"))}</span></a><button type="button" class="btn btn-gold btn-sm" id="hWel">${I.check}<span>${esc(W("ابدأ", "Get started"))}</span></button></div></div>` : ""}
        <h2 class="m-h">${esc(W("الأقسام", "Categories"))}</h2>
        <div class="m-cats">${cats}</div>
        ${isPro() ? "" : `<a class="m-proban" href="#/pro"><span class="m-ic">${I.trophy}</span><span><b>${esc(W("افتح المزيد مع Pro", "Unlock more with Pro"))}</b><small>${esc(W("حزم وأدوات إضافية وشعارك على التقارير", "Extra tools and packs, your logo on reports"))}</small></span>${I.arrow}</a>`}
        <div id="hFav"></div>
        <div id="hRec"></div>
        <h2 class="m-h">${esc(W("كل الأدوات", "All tools"))}</h2>
        ${groups().map(([k, n]) => { const g = T.list.filter((x) => groupOf(x) === k); return `<section class="m-group"><header class="m-gh"><span class="m-dot cat-${k}"></span><h3>${esc(L(n))}</h3><a href="#/tools/c/${k}">${esc(W("عرض القسم", "Open"))}</a></header><div class="m-list">${g.map(row).join("")}</div></section>`; }).join("")}
        <p class="m-foot">${esc(W("الأدوات تعليمية ومساندة ولا تحل محل التشريعات ومتطلبات الجهات الرقابية ودراسات منشأتك.", "The tools are educational and supportive; they don't replace regulations, authority requirements or your own site studies."))}</p>
      </div>
    </div></section>`,
    after() {
      const root = $("#app");
      const drawPins = () => {
        const fv = favs().map((id) => T.list.find((x) => x.id === id)).filter(Boolean), rc = recents().map((id) => T.list.find((x) => x.id === id));
        $("#hFav").innerHTML = `<h2 class="m-h">${esc(W("المفضلة", "Favourites"))}</h2>` + (fv.length ? `<div class="m-tiles">${fv.map(tile).join("")}</div>` : `<p class="m-hint">${I.star}<span>${esc(W("اضغط ☆ بجانب أي أداة لتظهر هنا.", "Tap ☆ next to any tool to pin it here."))}</span></p>`);
        $("#hRec").innerHTML = rc.length ? `<h2 class="m-h">${esc(W("آخر ما استخدمت", "Recently used"))}</h2><div class="m-tiles">${rc.map(tile).join("")}</div>` : "";
      };
      drawPins();
      wireRows(root, drawPins);
      const q = $("#hq");
      q.addEventListener("input", () => {
        const v = A.norm(q.value);
        $("#hMain").hidden = !!v; $("#hRes").hidden = !v;
        if (!v) return;
        const hits = T.list.filter((x) => hay(x).includes(v));
        $("#hRes").innerHTML = hits.length ? hits.map(row).join("") : `<div class="empty tk-empty">${I.search}<span>${esc(W("لا توجد أداة مطابقة.", "No matching tool."))}</span><a class="btn btn-ghost btn-sm" href="#/dictionary/${encodeURIComponent(q.value.trim())}">${I.book}<span>${esc(W("ابحث في القاموس", "Search the dictionary"))}</span></a></div>`;
      });
      const wb = $("#hWel"); wb && wb.addEventListener("click", () => { store.set("appWelcomed", true); const c = $(".m-welcome"); c && c.remove(); });
    },
  };
}

function category(k) {
  const g = groups().find(([key]) => key === k);
  if (!g) return A.pages.notfound();
  const list = T.list.filter((x) => groupOf(x) === k);
  return {
    title: L(g[1]),
    html: `<section class="m-cathead"><div class="wrap"><span class="m-ic m-ic-xl cat-${k}">${I[CAT_ICON[k]]}</span><h1 tabindex="-1">${esc(L(g[1]))}</h1><p>${esc(L(g[2]))}</p><span class="chip">${list.length} ${esc(W("أداة", "tools"))}</span></div></section>
      <section class="sec" style="padding-top:6px"><div class="wrap"><div class="m-list">${list.map(row).join("")}</div></div></section>`,
    after() { wireRows($("#app")); },
  };
}

A.pages.tools = (sub) => {
  const locked = lockedPage(sub); if (locked) return locked;
  if (!sub) return home();
  if (sub.startsWith("c/")) return category(sub.slice(2));
  return T.page(sub);
};
