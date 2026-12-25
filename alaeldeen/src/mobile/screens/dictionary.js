/* Dictionary built for the phone: instant search, category chips, a long list that renders in
   batches, and a screen per term (explanation in both languages, reference, related terms,
   pronunciation, favourite, share). "#/dictionary/<text>" that isn't a code opens the search. */
const A = window.APP, I = window.ICONS, S = window.SITE;
const { esc, L, t, $, $$, store } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);
const favs = () => store.get("favTerms", []) || [];
const termOf = (code) => S.dict.find((d) => d.code.toLowerCase() === String(code).toLowerCase());
const BATCH = 60;

function speak(text) {
  if (!("speechSynthesis" in window)) { A.toast(W("النطق غير مدعوم على هذا الجهاز", "Speech isn't supported on this device"), "bad"); return; }
  const u = new SpeechSynthesisUtterance(text); u.lang = "en-US"; u.rate = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u);
}

function list(query) {
  const cats = Object.entries(S.cats);
  return {
    title: W("قاموس الجودة", "Quality Dictionary"),
    html: `<section class="m-dict"><div class="wrap">
      <div class="md-top">
        <div class="searchbar">${I.search}<input type="search" id="dq" value="${esc(query || "")}" placeholder="${esc(W(`ابحث بين ${S.dict.length} مصطلحًا…`, `Search ${S.dict.length} terms…`))}" aria-label="${esc(t("dictPh"))}" autocomplete="off" enterkeyhint="search"></div>
        <div class="filters" role="group" aria-label="${esc(W("التصنيفات", "Categories"))}"><button type="button" class="chip" data-cat="" aria-pressed="true">${esc(t("allCats"))}</button><button type="button" class="chip" data-cat="fav" aria-pressed="false">★ ${esc(t("favOnly"))}</button>${cats.map(([k, v]) => `<button type="button" class="chip" data-cat="${k}" aria-pressed="false">${esc(L(v))}</button>`).join("")}</div>
      </div>
      <p class="note md-count" id="dcount" aria-live="polite"></p>
      <div class="md-list" id="terms"></div>
      <div id="dMore" class="md-more" aria-hidden="true"></div>
      <a class="btn btn-ghost md-suggest" id="dSuggest" href="#">${I.plus}<span>${esc(t("suggest"))}</span></a>
    </div></section>`,
    after() {
      let cat = "", shown = [], n = 0;
      const q = $("#dq"), box = $("#terms");
      const rowHtml = (d) => { const f = favs().includes(d.code); return `<a class="md-row" href="#/dictionary/${encodeURIComponent(d.code)}"><span class="md-code" dir="ltr">${esc(d.code)}</span><span class="md-tx"><b>${esc(A.lang === "ar" ? d.term_ar : d.term_en)}</b><small>${esc(A.lang === "ar" ? d.term_en : d.term_ar)}</small></span>${f ? `<span class="md-fav">${I.starF}</span>` : ""}</a>`; };
      const more = () => { const next = shown.slice(n, n + BATCH); box.insertAdjacentHTML("beforeend", next.map(rowHtml).join("")); n += next.length; };
      const draw = () => {
        const nq = A.norm(q.value), fv = favs();
        shown = S.dict.filter((d) => (cat === "fav" ? fv.includes(d.code) : !cat || d.category === cat) && (!nq || A.norm([d.code, d.term_en, d.term_ar, d.simple_explanation_ar, d.simple_explanation_en].join(" ")).includes(nq)));
        if (nq) { const rank = (d) => (A.norm(d.code) === nq || A.norm(d.term_en) === nq || A.norm(d.term_ar) === nq ? 0 : A.norm(d.code).startsWith(nq) ? 1 : A.norm(d.term_ar).includes(nq) || A.norm(d.term_en).includes(nq) ? 2 : 3); shown.sort((a, b) => rank(a) - rank(b)); }
        $("#dcount").textContent = `${shown.length} ${t("termsCount")}`;
        box.innerHTML = shown.length ? "" : `<div class="empty tk-empty">${I.search}<span>${esc(cat === "fav" ? W("لا توجد مصطلحات مفضلة بعد.", "No favourite terms yet.") : t("noResults"))}</span></div>`;
        n = 0; more();
      };
      q.addEventListener("input", draw);
      $$(".filters .chip").forEach((b) => b.addEventListener("click", () => { cat = b.dataset.cat; $$(".filters .chip").forEach((x) => x.setAttribute("aria-pressed", x === b)); draw(); A.haptic("light"); }));
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting && n < shown.length) more(); }), { rootMargin: "600px" });
      io.observe($("#dMore"));
      $("#dSuggest").addEventListener("click", (e) => { e.preventDefault(); const sub = W("اقتراح مصطلح لقاموس الجودة", "Quality Dictionary — term suggestion"); const body = W("الرمز/الاختصار:\nالمصطلح الإنجليزي:\nالمقابل العربي:\nالشرح المبسط:\nالمرجع:\n", "Code / abbreviation:\nEnglish term:\nArabic term:\nPlain explanation:\nReference:\n"); location.href = `mailto:${S.profile.email}?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(body)}`; });
      draw();
    },
  };
}

function detail(d) {
  const f = favs().includes(d.code), ar = A.lang === "ar";
  const exp = ar ? d.simple_explanation_ar : d.simple_explanation_en, other = ar ? d.simple_explanation_en : d.simple_explanation_ar;
  const related = (d.related || []).map((r) => termOf(r) ? `<a class="chip gold" href="#/dictionary/${encodeURIComponent(r)}" dir="ltr">${esc(r)}</a>` : `<span class="chip" dir="ltr">${esc(r)}</span>`).join("");
  return {
    title: d.code,
    html: `<section class="m-term"><div class="wrap">
      <header class="mt-head card">
        <span class="chip">${esc(L(S.cats[d.category]))}</span>
        <h1 tabindex="-1" dir="ltr">${esc(d.code)}</h1>
        <p class="mt-en" lang="en" dir="ltr">${esc(d.term_en)}</p>
        <p class="mt-ar" lang="ar" dir="rtl">${esc(d.term_ar)}</p>
        <div class="mt-acts">
          <button type="button" class="btn btn-ghost btn-sm" id="tSay">${I.sound}<span>${esc(t("listen"))}</span></button>
          <button type="button" class="btn btn-ghost btn-sm" id="tFav" aria-pressed="${f}">${f ? I.starF : I.star}<span>${esc(f ? t("unfav") : t("fav"))}</span></button>
          ${A.shareBtn({ k: W("قاموس الجودة · ", "Quality Dictionary · ") + L(S.cats[d.category]), t: d.code + " — " + (ar ? d.term_ar : d.term_en), b: [ar ? d.term_en : d.term_ar, exp, d.example_ar ? t("example") + ": " + (ar ? d.example_ar : d.example_en) : ""].filter(Boolean), h: "#/dictionary/" + encodeURIComponent(d.code) }, t("share"))}
        </div>
      </header>
      <section class="card mt-sec"><h2>${esc(W("الشرح المبسّط", "Plain explanation"))}</h2><p class="mt-exp">${esc(exp)}</p>
        ${other ? `<details class="mt-other"><summary>${esc(ar ? "English explanation" : "الشرح بالعربية")}</summary><p lang="${ar ? "en" : "ar"}" dir="${ar ? "ltr" : "rtl"}">${esc(other)}</p></details>` : ""}</section>
      ${d.example_ar ? `<section class="card mt-sec"><h2>${esc(t("example"))}</h2><p>${esc(ar ? d.example_ar : d.example_en)}</p></section>` : ""}
      ${d.ref ? `<section class="card mt-sec mt-ref"><h2>${esc(W("المرجع", "Reference"))}</h2><p dir="ltr">${esc(d.ref)}</p></section>` : ""}
      ${related ? `<section class="card mt-sec"><h2>${esc(t("related"))}</h2><div class="skills">${related}</div></section>` : ""}
      <a class="btn btn-ghost mt-back" href="#/dictionary">${I.book}<span>${esc(W("كل المصطلحات", "All terms"))}</span></a>
    </div></section>`,
    after() {
      $("#tSay").addEventListener("click", () => speak(d.term_en));
      $("#tFav").addEventListener("click", () => {
        const l = favs(), i = l.indexOf(d.code); i >= 0 ? l.splice(i, 1) : l.push(d.code); store.set("favTerms", l);
        const on = i < 0; const b = $("#tFav"); b.setAttribute("aria-pressed", on); b.innerHTML = `${on ? I.starF : I.star}<span>${esc(on ? t("unfav") : t("fav"))}</span>`;
        A.toast(on ? W("أضيف إلى المفضلة", "Added to favourites") : W("أزيل من المفضلة", "Removed from favourites")); A.haptic("light");
      });
    },
  };
}

A.pages.dictionary = (code) => {
  if (!code) return list("");
  const c = decodeURIComponent(code), d = termOf(c);
  return d ? detail(d) : list(c);
};
