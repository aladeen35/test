/* Learn tab (Quality Lamp): progress ring, "continue" card, lessons, learning paths, knowledge
   articles and a way into the dictionary. Lessons themselves keep the shared lesson screen. */
const A = window.APP, I = window.ICONS, S = window.SITE;
const { esc, L, t, $, store } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);
const lessonPage = A.pages.lesson;

function stats() {
  const p = A.prog.get(), ready = S.modules.filter((m) => m.status === "ready");
  const attempts = Object.values(p.quiz).flat();
  const avg = attempts.length ? Math.round(attempts.reduce((s, a) => s + (a.score / a.total) * 100, 0) / attempts.length) : 0;
  const badges = ready.filter((m) => p.done[m.id] && (p.quiz[m.id] || []).some((a) => a.score / a.total >= 0.75));
  const done = ready.filter((m) => p.done[m.id]).length;
  return { p, ready, attempts, avg, badges, done };
}

const ring = (pct) => { const c = 2 * Math.PI * 34; return `<svg class="ml-ring" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="34" fill="none" stroke="var(--surface-3)" stroke-width="8"/><circle cx="40" cy="40" r="34" fill="none" stroke="var(--teal)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(pct / 100) * c} ${c}" transform="rotate(-90 40 40)"/></svg>`; };

function learnHome() {
  const st = stats(), pct = st.ready.length ? Math.round((st.done / st.ready.length) * 100) : 0;
  const next = st.ready.find((m) => !st.p.done[m.id]);
  const modRow = (m, i) => {
    const done = st.p.done[m.id], ready = m.status === "ready", best = Math.max(0, ...(st.p.quiz[m.id] || []).map((a) => Math.round((a.score / a.total) * 100)));
    return `<a class="ml-mod card" href="#/lamp/${m.id}"><span class="ml-n" dir="ltr">${String(i + 1).padStart(2, "0")}</span><span class="ml-tx"><span class="ml-meta"><span class="chip teal" dir="ltr">${esc(m.code)}</span>${ready ? `<span>${m.mins} ${esc(t("min"))}</span>` : ""}</span><b>${esc(L(m.title))}</b><small>${esc(L(m.blurb))}</small>
      <span class="ml-st">${!ready ? `<span class="chip">${esc(t("soon"))}</span>` : done ? `<span class="chip ok">${I.check} ${esc(t("completed"))}${best ? ` · ${best}%` : ""}</span>` : `<span class="ml-go">${esc(t("start"))} ${I.arrow}</span>`}</span></span></a>`;
  };
  return {
    title: W("التعلّم", "Learn"),
    html: `<section class="m-learn lamp-theme"><div class="wrap">
      <div class="ml-hero card">
        <div class="ml-prog">${ring(pct)}<b dir="ltr">${pct}%</b></div>
        <div class="ml-ht"><span class="eyebrow">${esc(t("lampT"))}</span><h1 tabindex="-1">${esc(W("تعلّم. طبّق. تميّز.", "Learn. Apply. Excel."))}</h1>
          <p>${esc(W(`${st.done} من ${st.ready.length} دروس مكتملة · متوسط الاختبارات ${st.avg}%`, `${st.done} of ${st.ready.length} lessons done · quiz average ${st.avg}%`))}</p></div>
        ${next ? `<a class="btn btn-teal ml-cont" href="#/lamp/${next.id}">${I.lamp}<span>${esc(st.attempts.length || st.done ? W("تابع", "Continue") : W("ابدأ", "Start"))}: ${esc(L(next.title))}</span></a>` : `<p class="ml-all">${I.award}<span>${esc(W("أكملت كل الدروس المتاحة — أحسنت!", "You've finished every available lesson — well done!"))}</span></p>`}
      </div>
      ${st.badges.length ? `<div class="ml-badges">${st.badges.map((m) => `<span class="chip teal">${I.award} ${esc(L(m.title))}</span>`).join("")}</div>` : ""}
      <h2 class="m-h">${esc(t("modules"))}</h2>
      <div class="ml-mods">${S.modules.map(modRow).join("")}</div>
      <h2 class="m-h">${esc(t("paths"))}</h2>
      <div class="ml-paths">${S.paths.map((p) => `<div class="card ml-path"><b>${esc(L(p.t))}</b><ol>${p.mods.map((id) => { const m = S.modules.find((x) => x.id === id); return `<li><a href="#/lamp/${id}">${esc(L(m.title))}</a>${st.p.done[id] ? ` <span class="ml-ok">${I.check}</span>` : ""}</li>`; }).join("")}</ol></div>`).join("")}</div>
      <h2 class="m-h">${esc(W("اقرأ أيضًا", "Read next"))}</h2>
      <div class="ml-arts">${S.articles.slice(0, 4).map((a) => `<a class="ml-art card" href="#/knowledge/${a.id}"><span class="chip ${a.type === "guide" ? "teal" : "gold"}">${esc(a.type === "guide" ? t("typeGuide") : t("typeArticle"))}</span><b>${esc(L(a.title))}</b><small>${a.mins} ${esc(t("readMin"))}</small></a>`).join("")}</div>
      <a class="btn btn-ghost ml-more" href="#/knowledge">${I.stack}<span>${esc(W("كل المقالات والأدلة", "All articles and guides"))}</span></a>
      <a class="card ml-dict" href="#/dictionary"><span class="m-ic">${I.book}</span><span><b>${esc(W("قاموس الجودة", "Quality Dictionary"))}</b><small>${esc(W(`${S.dict.length} مصطلحًا بالعربية والإنجليزية مع المرجع`, `${S.dict.length} terms in Arabic and English with references`))}</small></span>${I.arrow}</a>
      ${st.attempts.length || st.done ? `<button type="button" class="btn btn-ghost btn-sm ml-reset" id="mlReset">${I.trash}<span>${esc(t("resetProgress"))}</span></button>` : ""}
    </div></section>`,
    after() {
      const r = $("#mlReset");
      r && r.addEventListener("click", () => { if (confirm(t("confirmReset"))) { store.del("progress"); A.route(); } });
    },
  };
}

A.pages.lamp = (id) => (id ? lessonPage(id) : learnHome());
