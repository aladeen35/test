/* About (profile) screen built for the phone: hero, quick actions, summary, details, experience
   timeline, education, certifications, skills and achievements. */
const A = window.APP, I = window.ICONS, S = window.SITE;
const { esc, L, t, fmtDate } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);

const months = (from, to) => { const a = new Date(from + "-01"), b = to ? new Date(to + "-01") : new Date(); return Math.max(1, (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1); };
const span = (from, to) => { const m = months(from, to), y = Math.floor(m / 12), r = m % 12; return W([y ? `${y} ${y === 1 ? "سنة" : y === 2 ? "سنتان" : y <= 10 ? "سنوات" : "سنة"}` : "", r ? `${r} ${r === 1 ? "شهر" : r === 2 ? "شهران" : r <= 10 ? "أشهر" : "شهرًا"}` : ""].filter(Boolean).join(" و"), [y ? `${y} yr${y > 1 ? "s" : ""}` : "", r ? `${r} mo` : ""].filter(Boolean).join(" ")); };

A.pages.about = (sub) => {
  const pr = S.profile, cv = A.lang === "ar" ? "AR" : "EN";
  const act = (href, icon, label, o = {}) => `<a class="ma-act" href="${href}"${o.ext ? ' target="_blank" rel="noopener"' : ""}${o.dl ? " download" : ""}><span>${I[icon]}</span><b>${esc(label)}</b></a>`;
  const certs = (g) => pr.certs.filter((c) => c.g === g).map((c) => `<li><span class="ma-ci">${I.award}</span><span><b>${esc(L(c.n))}</b>${c.by ? `<small>${esc(L(c.by))}</small>` : ""}</span></li>`).join("");
  return {
    title: t("profileT"),
    html: `<section class="m-about"><div class="wrap">
      <header class="ma-hero card">
        <img class="ma-photo" src="assets/headshot.webp" alt="${esc(L(pr.name))}" width="112" height="112">
        <h1 tabindex="-1">${esc(L(pr.name))}</h1>
        <p class="ma-title">${esc(L(pr.title))}</p>
        <p class="ma-loc">${I.pin}<span>${esc(L(pr.location))}</span></p>
        <div class="ma-acts">
          ${act(`cv/Alaeldeen_Omer_CV_${cv}.pdf`, "download", W("السيرة الذاتية", "CV (PDF)"), { dl: true })}
          ${act(`https://wa.me/${pr.whatsapp}`, "wa", W("واتساب", "WhatsApp"), { ext: true })}
          ${act(`mailto:${pr.email}`, "mail", W("البريد", "Email"))}
          ${act("https://linkedin.com/in/aladeen35/", "linkedin", "LinkedIn", { ext: true })}
        </div>
      </header>

      <section class="card ma-sec"><h2>${esc(t("summary"))}</h2><p>${esc(L(pr.summary))}</p>
        <dl class="ma-kv"><div><dt>${esc(t("languages"))}</dt><dd>${esc(L(pr.languages))}</dd></div><div><dt>${esc(t("email"))}</dt><dd><a href="mailto:${pr.email}" dir="ltr">${pr.email}</a></dd></div><div><dt>${esc(t("phone"))}</dt><dd><a href="tel:${pr.phone.replace(/\s/g, "")}" dir="ltr">${pr.phone}</a></dd></div></dl>
        <div class="ma-cvs"><a class="btn btn-ghost btn-sm" href="cv/Alaeldeen_Omer_CV_AR.pdf" download>${I.download}<span>${esc(t("cvAr"))}</span></a><a class="btn btn-ghost btn-sm" href="cv/Alaeldeen_Omer_CV_EN.pdf" download>${I.download}<span>${esc(t("cvEn"))}</span></a><a class="btn btn-ghost btn-sm" href="https://youtu.be/-ETJpZbi5O4" target="_blank" rel="noopener">${I.play}<span>${esc(t("aboutVideo"))}</span></a></div>
      </section>

      <section class="card ma-sec"><h2>${esc(t("competencies"))}</h2><ul class="ticks">${pr.competencies.map((c) => `<li>${esc(L(c))}</li>`).join("")}</ul></section>

      <section class="ma-sec" id="experience"><h2 class="m-h">${esc(t("experience"))}</h2>
        <ol class="ma-tl">${pr.experience.map((e) => `<li><span class="ma-dot"></span><div class="card"><div class="ma-when"><span class="chip gold">${e.year ? esc(e.year) : `${esc(fmtDate(e.from, { year: "numeric", month: "short" }))} — ${esc(e.to ? fmtDate(e.to, { year: "numeric", month: "short" }) : t("present"))}`}</span>${e.year ? `<span class="chip">${esc(W("تدريب", "Training"))}</span>` : `<span class="chip">${esc(span(e.from, e.to))}</span>`}</div>
          <h3>${esc(L(e.role))}</h3><p class="ma-org">${esc(L(e.org))}</p><ul class="ticks">${e.points.map((p) => `<li>${esc(L(p))}</li>`).join("")}</ul></div></li>`).join("")}</ol>
      </section>

      <section class="ma-sec" id="certifications"><h2 class="m-h">${esc(t("education"))}</h2>
        <div class="card ma-edu"><span class="m-ic">${I.book}</span><div><b>${esc(L(pr.education.degree))}</b><p>${esc(L(pr.education.school))} · ${pr.education.years}</p><small>${esc(L(pr.education.grade))}</small></div></div>
        <h2 class="m-h">${esc(t("certFS"))}</h2><ul class="card ma-certs">${certs("fs")}</ul>
        <h2 class="m-h">${esc(t("certPD"))}</h2><ul class="card ma-certs">${certs("pd")}</ul>
      </section>

      <section class="card ma-sec"><h2>${esc(t("skills"))}</h2><div class="skills">${pr.skills.map((s) => `<span class="chip gold" dir="ltr">${esc(s)}</span>`).join("")}</div></section>
      <section class="card ma-sec"><h2>${esc(t("achievements"))}</h2><ul class="ticks">${pr.achievements.map((a) => `<li>${esc(L(a))}</li>`).join("")}</ul></section>
      <a class="card ma-proj" href="#/projects"><span class="m-ic cat-plans">${I.trophy}</span><span><b>${esc(W("المشاريع والإنجازات", "Projects & achievements"))}</b><small>${esc(W("المشكلة، دوري، الطريقة والنتيجة", "Problem, role, method and result"))}</small></span>${I.arrow}</a>
    </div></section>`,
    after() { if (sub) { const el = document.getElementById(sub); if (el) setTimeout(() => A.scrollTo(el, false), 60); } },
  };
};
