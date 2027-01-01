/* Paid features UI: the upgrade screen (#/pro), the locked-tool screen, report identity
   (#/brand, Pro) and the combined monthly report (#/monthly, Pro). */
import { PACKS, PRO, PRO_TOOLS, owns, isPro, packOf, lockOf, isPending, prices, buy, refresh, onStore, demo, resetDemo } from "../store.js";
const A = window.APP, I = window.ICONS, T = window.TOOLS, H = T.h;
const { esc, L, $, $$, store } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);
const LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const tool = (id) => T.list.find((x) => x.id === id);
export const lockBadge = (id) => { const l = lockOf(id); return l ? `<span class="m-lock is-${l}">${LOCK}${esc(l === "pro" ? "Pro" : W("حزمة", "Pack"))}</span>` : ""; };

/* ---------- buying ---------- */
const buyBtn = (id, label, cls) => owns(id) || (id !== PRO && isPro())
  ? `<p class="mp-own">${I.check}<span>${esc(W("مفتوح لديك", "Unlocked"))}</span></p>`
  : `<button type="button" class="btn ${cls}" data-buy="${id}"><span>${esc(label)}</span><b class="mp-price" data-price="${id}" dir="auto">…</b></button>${isPending(id) ? `<p class="mp-pend">${esc(W("عملية الدفع قيد المعالجة لدى Google Play. ستُفتح الميزة فور اكتمالها.", "Your payment is being processed by Google Play. This unlocks as soon as it completes."))}</p>` : ""}`;
const foot = () => `<p class="note mp-note">${esc(W("دفعة واحدة بلا اشتراك. تتم عملية الدفع عبر Google Play ولا يصلنا أي من بيانات بطاقتك.", "One payment, no subscription. Google Play handles the payment; we never see your card details."))}</p>
  <button type="button" class="btn btn-ghost" id="mpRestore">${I.check}<span>${esc(W("استعادة المشتريات", "Restore purchases"))}</span></button>${demo ? `<p class="disclaimer">${esc(W("نسخة تجريبية: الشراء هنا محاكاة ولا يُدفع أي مبلغ.", "Demo build: purchases are simulated and nothing is charged."))}</p><button type="button" class="btn btn-ghost btn-sm" id="mpReset">${esc(W("إلغاء المشتريات التجريبية", "Reset demo purchases"))}</button>` : ""}`;

function wire() {
  const root = $("#app");
  prices().then((p) => $$("[data-price]", root).forEach((el) => { const v = p && p[el.dataset.price]; el.textContent = v || ""; el.hidden = !v; el.closest("button").dataset.off = v ? "" : "1"; }));
  $$("[data-buy]", root).forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.off === "1") { A.toast(W("تعذّر الوصول إلى Google Play. تأكد من الاتصال ومن تثبيت التطبيق من المتجر.", "Couldn't reach Google Play. Check your connection and that the app was installed from the store."), "bad"); return; }
    b.disabled = true;
    const r = await buy(b.dataset.buy);
    b.disabled = false;
    if (r === "owned") { A.haptic("success"); A.toast(W("تم الفتح — شكرًا لدعمك!", "Unlocked — thank you for your support!")); }
    else if (r === "pending") A.toast(W("الدفع قيد المعالجة", "Payment pending"));
    else if (r === "error") A.toast(W("لم تكتمل العملية. لم يُفتح شيء، حاول مرة أخرى.", "The purchase didn't complete. Nothing was unlocked; please try again."), "bad");
  }));
  $("#mpRestore") && $("#mpRestore").addEventListener("click", async () => {
    const ok = await refresh(), n = Object.keys(PACKS).filter(owns).length + (isPro() ? 1 : 0);
    A.toast(!ok ? W("تعذّر الوصول إلى Google Play.", "Couldn't reach Google Play.") : n ? W("تمت استعادة مشترياتك", "Purchases restored") : W("لا توجد مشتريات على هذا الحساب.", "No purchases on this Google account."), ok ? undefined : "bad");
  });
  $("#mpReset") && $("#mpReset").addEventListener("click", resetDemo);
}
// a purchase, refund or restore redraws the screens that depend on it, never a form being filled in
onStore(() => { const h = location.hash.replace(/^#\/?/, ""); const shown = document.querySelector(".m-paywall, .m-pro, .m-home, .m-cathead, .m-more"); if (shown || !h) A.route(); });

const chips = (ids) => `<ul class="mp-tools">${ids.map((id) => `<li>${I.check}<span>${esc(L(tool(id).t))}</span></li>`).join("")}</ul>`;
const packCard = (id) => { const p = PACKS[id]; return `<section class="card mp-pack"><header><span class="m-ic cat-${p.cat}">${I[p.icon]}</span><div><h2>${esc(L(p.t))}</h2><p>${esc(L(p.d))}</p></div></header>${chips(p.tools)}${buyBtn(id, W("افتح الحزمة", "Unlock pack"), "btn-ghost")}</section>`; };
const proCard = () => `<section class="card mp-pro"><header><span class="m-ic">${I.trophy}</span><div><h2>Pro</h2><p>${esc(W("كل شيء مفتوح، بما فيه الحزمتان.", "Everything unlocked, both packs included."))}</p></div></header>
  <ul class="mp-tools"><li>${I.check}<span><b>${esc(W("حزمة الملصقات وحزمة الخطط", "Labels pack and Plans pack"))}</b></span></li><li>${I.check}<span><b>${esc(W("شعار منشأتك واسمها على التقارير", "Your company logo and name on reports"))}</b></span></li><li>${I.check}<span><b>${esc(W("تقرير شهري مجمّع من كل سجلاتك", "One monthly report from all your records"))}</b></span></li>${PRO_TOOLS.map((id) => `<li>${I.check}<span>${esc(L(tool(id).t))}</span></li>`).join("")}</ul>${buyBtn(PRO, W("افتح Pro", "Unlock Pro"), "btn-gold")}</section>`;

A.pages.pro = () => {
  const free = T.list.length - Object.values(PACKS).reduce((n, p) => n + p.tools.length, 0) - PRO_TOOLS.length;
  return {
    title: "Pro",
    html: `<section class="sec m-pro"><div class="wrap"><h1 tabindex="-1">${esc(isPro() ? W("لديك Pro", "You have Pro") : W("افتح المزيد", "Unlock more"))}</h1><p class="mp-lead">${esc(W(`${free} أداة مجانية دائمًا. اختر حزمة تحتاجها، أو افتح كل شيء مع Pro.`, `${free} tools are always free. Pick the pack you need, or unlock everything with Pro.`))}</p>
      ${proCard()}${Object.keys(PACKS).map(packCard).join("")}
      ${isPro() ? `<div class="m-rows"><a class="m-r" href="#/brand"><span class="m-ic">${I.tag}</span><span class="m-rt"><b>${esc(W("هوية التقارير", "Report identity"))}</b></span></a><a class="m-r" href="#/monthly"><span class="m-ic cat-plans">${I.chart}</span><span class="m-rt"><b>${esc(W("التقرير الشهري", "Monthly report"))}</b></span></a></div>` : ""}
      ${foot()}</div></section>`,
    after: wire,
  };
};

const paywall = (o) => ({
  title: o.title,
  html: `<section class="sec m-paywall"><div class="wrap"><header class="mw-head"><span class="m-ic m-ic-xl cat-${o.cat}">${I[o.icon] || I.tools}</span><h1 tabindex="-1">${esc(o.title)}</h1><p>${esc(o.desc)}</p><span class="chip gold">${LOCK} ${esc(o.pack ? L(PACKS[o.pack].t) : "Pro")}</span></header>
    ${o.pack ? packCard(o.pack) : ""}${proCard()}${foot()}</div></section>`,
  after: wire,
});

/** The upgrade screen for a locked tool, or null when the tool is open. */
export const lockedPage = (id) => {
  const x = id && tool(id);
  return x && lockOf(x.id) ? paywall({ title: L(x.t), desc: L(x.d), icon: x.icon, cat: T.groupOf(x), pack: packOf(x.id) }) : null;
};

/* ---------- report identity (Pro) ---------- */
const brand = () => store.get("brand", {}) || {};
A.reportBrand = () => { const b = brand(); return isPro() && (b.name || b.logo) ? b : null; };
const readLogo = (file) => new Promise((res, rej) => {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 10 * 1048576) { rej(new Error("type")); return; }
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = () => { const k = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL("image/png")); };
  img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("image")); };
  img.src = url;
});
A.pages.brand = () => {
  const title = W("هوية التقارير", "Report identity"), desc = W("شعار منشأتك واسمها أعلى كل تقرير مطبوع أو PDF.", "Your company logo and name at the top of every printed or PDF report.");
  if (!isPro()) return paywall({ title, desc, icon: "tag", cat: "practical" });
  return {
    title,
    html: `${A.pageHead(title, desc, null)}<section class="sec" style="padding-top:4px"><div class="wrap"><form class="card" id="brF" novalidate><div class="form"><div class="field full"><label for="brN">${esc(W("اسم المنشأة", "Company name"))}</label><input id="brN" type="text" maxlength="80" value="${esc(brand().name || "")}"></div>
      <div class="field full"><span class="lbl">${esc(W("الشعار", "Logo"))}</span><div id="brL" class="mb-logo"></div><label class="btn btn-ghost">${I.plus}<span>${esc(W("اختر صورة", "Choose an image"))}</span><input type="file" id="brFile" accept="image/png,image/jpeg,image/webp" hidden></label><span class="hint">${esc(W("PNG بخلفية شفافة يعطي أفضل نتيجة. تبقى الصورة على جهازك.", "A PNG with a transparent background looks best. The image stays on your device."))}</span></div></div>
      <div class="row tk-actions"><button class="btn btn-gold" type="submit">${I.check}<span>${esc(A.t("save"))}</span></button><button type="button" class="btn btn-ghost" id="brTest">${I.printer}<span>${esc(W("تجربة", "Preview"))}</span></button></div></form></div></section>`,
    after() {
      let logo = brand().logo || "";
      const draw = () => { $("#brL").innerHTML = logo ? `<img src="${logo}" alt=""><button type="button" class="btn btn-ghost btn-sm" id="brX">${I.trash}<span>${esc(A.t("del"))}</span></button>` : ""; const x = $("#brX"); x && x.addEventListener("click", () => { logo = ""; draw(); }); };
      const save = () => store.set("brand", { name: $("#brN").value.trim(), logo });
      draw();
      $("#brFile").addEventListener("change", async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; try { logo = await readLogo(f); draw(); } catch { A.toast(W("اختر صورة PNG أو JPG أو WebP أصغر من 10 ميجابايت.", "Choose a PNG, JPG or WebP image under 10 MB."), "bad"); } });
      $("#brF").addEventListener("submit", (e) => { e.preventDefault(); if (save()) { A.toast(A.t("saved")); A.haptic("success"); } });
      $("#brTest").addEventListener("click", () => { if (save()) H.printHtml(W("تقرير تجريبي", "Sample report"), H.kvTable([[W("البند", "Item"), W("مثال على شكل التقرير", "An example of how reports look")]])); });
    },
  };
};

/* ---------- monthly report (Pro) ---------- */
const arr = (id) => { const v = store.get("tool:" + id, []); return Array.isArray(v) ? v : []; };
const num = (v) => v !== "" && v != null && Number.isFinite(Number(v));
const deviates = (r) => num(r.reading) && ((num(r.min) && +r.reading < +r.min) || (num(r.max) && +r.reading > +r.max));
const count = (rows, key) => { const m = new Map(); rows.forEach((r) => { const k = String(r[key] || "—").trim(); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1]); };
export function monthly(ym) {
  const inM = (id, k) => arr(id).filter((r) => String(r[k] || "").slice(0, 7) === ym);
  const insp = inM("inspection", "date"), scored = insp.filter((r) => num(r.pct)), temp = inM("temp", "at").filter((r) => num(r.reading)), dev = temp.filter(deviates);
  const ncr = inM("ncr", "date"), comp = inM("complaints", "at"), swab = inM("swab", "date"), rcv = inM("receiving", "at"), cal = inM("calibration", "date");
  return { insp, avg: scored.length ? Math.round(scored.reduce((s, r) => s + Number(r.pct), 0) / scored.length) : null, temp, dev, devBy: count(dev, "equip"), ncr, open: ncr.filter((r) => r.status !== "verified"), ncrBy: count(ncr, "dept"), comp, compOpen: comp.filter((r) => r.status !== "closed"), compBy: count(comp, "product"), swab, swabFail: swab.filter((r) => r.status === "fail"), rcv, rej: rcv.filter((r) => r.decision === "reject"), cal, calFail: cal.filter((r) => r.result === "fail") };
}
A.pages.monthly = () => {
  const title = W("التقرير الشهري", "Monthly report"), desc = W("تفتيش وحرارة وNCR وشكاوى ومسحات واستلام ومعايرة في صفحة واحدة.", "Inspections, temperatures, NCRs, complaints, swabs, receiving and calibration on one page.");
  if (!isPro()) return paywall({ title, desc, icon: "chart", cat: "plans" });
  const d = new Date(), now = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const months = Array.from({ length: 12 }, (_, i) => { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); return [`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`, x.toLocaleDateString(A.lang === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", { month: "long", year: "numeric" })]; });
  const rows = (m) => [
    [W("التفتيش", "Inspections"), m.insp.length, m.avg == null ? "—" : W(`متوسط الامتثال ${m.avg}%`, `average compliance ${m.avg}%`)],
    [W("قراءات الحرارة", "Temperature readings"), m.temp.length, m.temp.length ? W(`${m.dev.length} انحراف (${Math.round((m.dev.length / m.temp.length) * 1000) / 10}%)`, `${m.dev.length} deviations (${Math.round((m.dev.length / m.temp.length) * 1000) / 10}%)`) : "—"],
    [W("تقارير NCR", "NCRs"), m.ncr.length, W(`${m.open.length} غير محققة بعد`, `${m.open.length} not verified yet`)],
    [W("الشكاوى", "Complaints"), m.comp.length, W(`${m.compOpen.length} غير مغلقة`, `${m.compOpen.length} not closed`)],
    [W("المسحات", "Swabs"), m.swab.length, W(`${m.swabFail.length} غير مطابقة`, `${m.swabFail.length} failed`)],
    [W("الاستلام", "Receiving checks"), m.rcv.length, W(`${m.rej.length} مرفوضة`, `${m.rej.length} rejected`)],
    [W("المعايرة", "Calibrations"), m.cal.length, W(`${m.calFail.length} غير مطابقة`, `${m.calFail.length} failed`)],
  ];
  const lists = (m) => [[W("أكثر الأجهزة انحرافًا", "Equipment with most deviations"), m.devBy], [W("NCR حسب القسم", "NCRs by department"), m.ncrBy], [W("الشكاوى حسب المنتج", "Complaints by product"), m.compBy]].filter(([, l]) => l.length);
  const table = (m) => `<table class="t" style="min-width:0"><tr><th>${esc(W("السجل", "Record"))}</th><th>${esc(W("العدد", "Count"))}</th><th>${esc(W("النتيجة", "Result"))}</th></tr>${rows(m).map((r) => `<tr><td>${esc(r[0])}</td><td><b>${r[1]}</b></td><td>${esc(r[2])}</td></tr>`).join("")}</table>`;
  return {
    title,
    html: `${A.pageHead(title, desc, null)}<section class="sec" style="padding-top:4px"><div class="wrap"><div class="field"><label for="mrM">${esc(W("الشهر", "Month"))}</label><select id="mrM">${months.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join("")}</select></div><div id="mrB" style="margin-top:16px"></div>
      <div class="row tk-actions"><button type="button" class="btn btn-gold" id="mrP">${I.printer}<span>${esc(A.t("print"))}</span></button><a class="btn btn-ghost" href="#/brand">${I.tag}<span>${esc(W("هوية التقارير", "Report identity"))}</span></a></div></div></section>`,
    after() {
      let m = monthly(now);
      const draw = () => { m = monthly($("#mrM").value); $("#mrB").innerHTML = `<div class="mr-grid">${rows(m).map((r) => `<div class="card"><small>${esc(r[0])}</small><b>${r[1]}</b><span>${esc(r[2])}</span></div>`).join("")}</div>${lists(m).map(([h, l]) => `<section class="card" style="margin-top:12px"><h2 style="font-size:18px">${esc(h)}</h2>${l.slice(0, 5).map(([k, n]) => `<div class="mr-l"><span>${esc(k)}</span><b>${n}</b></div>`).join("")}</section>`).join("")}`; };
      $("#mrM").addEventListener("change", draw); draw();
      $("#mrP").addEventListener("click", () => H.printHtml(`${title} — ${$("#mrM").selectedOptions[0].textContent}`, table(m) + lists(m).map(([h, l]) => `<h3 style="margin-top:14px">${esc(h)}</h3>${H.kvTable(l.slice(0, 10).map(([k, n]) => [k, n]))}`).join("")));
    },
  };
};
