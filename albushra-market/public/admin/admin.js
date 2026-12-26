// Admin dashboard + phone app for سوق بشرى الرقمي (admin.albushra.app).
import { $, $$, esc, ar, money, sdg, size, date, ago, left, api, toast, dialog, enablePush, pushState, ApiError, STAGE_AR, RISK_AR, TYPE_AR } from "/assets/lib.js";
import { area, donut, hbars, vbars, spark, short } from "/charts.js";

const root = $("#root");
let ME = null, BADGES = {}, PERIOD = Number(localStorage.getItem("period") || 30), pollT = null, lastFeed = 0;
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data && e.data.type === "push") { refreshBadges(); toast(e.data.title); } });

const IC = {
  home: '<svg viewBox="0 0 24 24"><path d="M3 11 12 3l9 8M5 9.5V21h14V9.5"/></svg>',
  review: '<svg viewBox="0 0 24 24"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>',
  kyc: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17a3.5 3.5 0 0 1 7 0M14 10h4M14 13.5h4"/></svg>',
  money: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v5M18 9.5v5"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2ZM10 21h4"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',
  refund: '<svg viewBox="0 0 24 24"><path d="M4 10h11a5 5 0 0 1 0 10h-3M4 10l4-4M4 10l4 4"/></svg>',
  bank: '<svg viewBox="0 0 24 24"><path d="M3 10 12 4l9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></svg>',
  box: '<svg viewBox="0 0 24 24"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5v-9ZM3 7.5 12 12l9-4.5M12 12v9"/></svg>',
  store: '<svg viewBox="0 0 24 24"><path d="M4 9h16l-1.5-5h-13L4 9Zm0 0v11h16V9M9 20v-6h6v6"/></svg>',
  chat: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4V5Z"/></svg>',
  log: '<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6V3Zm8 0v5h5M9 12h7M9 16h7"/></svg>',
  team: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3 3 0 0 1 0 6M17.5 14a5.5 5.5 0 0 1 3.5 6"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
};
const NAV = [
  ["", "لوحة القيادة", "home", null, "overview"],
  ["review", "مراجعة الأعمال", "review", "reviews", "content"],
  ["kyc", "توثيق الناشرين", "kyc", "kyc", "kyc"],
  ["payments", "مطابقة المدفوعات", "money", "payments", "finance"],
  ["refunds", "الاسترداد", "refund", "refunds", "finance"],
  ["payouts", "سحب الأرباح", "bank", "payouts", "finance"],
  ["topups", "شحن المحافظ", "money", null, "finance"],
  ["fraud", "مراقبة الاحتيال", "flag", null, "finance"],
  ["reports", "البلاغات", "flag", "reports", "reports"],
  ["items", "الأعمال", "box", null, "content"],
  ["collections", "المجموعات المختارة", "box", null, "content"],
  ["prereg", "التسجيل المسبق", "review", null, "content"],
  ["promotions", "الإعلانات المموّلة", "money", null, "finance"],
  ["publishers", "الناشرون", "store", null, "overview"],
  ["support", "الدعم", "chat", "tickets", "support"],
  ["audit", "سجل التدقيق", "log", null, "audit"],
  ["team", "الفريق والصلاحيات", "team", null, "team"],
  ["settings", "الإعدادات والطوارئ", "gear", null, "overview"],
];
const can = (area) => ME && ME.areas.includes(area);
const path = () => location.pathname.replace(/^\/+|\/+$/g, "");
function nav(to) { history.pushState({}, "", to); if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(() => render()); else render(); }
document.addEventListener("click", (e) => {
  const a = e.target.closest("a[data-nav]");
  if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); nav(a.getAttribute("href")); }
});
window.addEventListener("popstate", render);

function fail(e) {
  if (e instanceof ApiError && (e.status === 401 || (e.data && e.data.setup2fa))) return boot();
  toast(e.message, "err");
}

// ------------------------------------------------------------ auth
async function boot() {
  try {
    const me = await api("/api/admin/me");
    ME = me;
    shell();
    await refreshBadges();
    render();
    clearInterval(pollT);
    pollT = setInterval(() => { if (!document.hidden) refreshBadges(); }, 30000);
  } catch (e) {
    if (e.data && e.data.setup2fa) return setup2fa();
    if (e.data && e.data.need2fa) return stepUp();
    if (e.status === 401 || e.status === 403) return login(e.status === 403 ? e.message : "");
    root.innerHTML = `<div class="login"><p>${esc(e.message)}</p></div>`;
  }
}
function brand() { return '<div class="brand"><img src="/assets/brand/mark-96.webp" width="56" height="56" alt=""></div>'; }
function login(msg) {
  root.innerHTML = `<div class="login">${brand()}<h1>إدارة سوق بشرى</h1><p class="muted" style="text-align:center">للفريق فقط. كل دخول وفعل يُسجَّل.</p>${msg ? `<p class="note">${esc(msg)}</p>` : ""}
    <form class="form" id="f"><label>البريد<input name="email" type="email" required dir="ltr" autocomplete="username"></label>
    <label>كلمة المرور<input name="password" type="password" required autocomplete="current-password"></label>
    <label>رمز التحقق بخطوتين<input name="code" inputmode="numeric" maxlength="6" dir="ltr" autocomplete="one-time-code" placeholder="إن كان مفعّلاً"></label>
    <button class="btn primary big">دخول</button></form></div>`;
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { const d = await api("/api/auth/login", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); if (!d.staff) return login("هذا الحساب ليس من فريق الإدارة"); boot(); }
    catch (er) { toast(er.message, "err"); }
  });
}
async function stepUp() {
  root.innerHTML = `<div class="login">${brand()}<h1>رمز التحقق</h1><form class="form" id="f"><label>الرمز من تطبيق المصادقة<input name="code" inputmode="numeric" maxlength="6" required dir="ltr" autocomplete="one-time-code"></label><button class="btn primary big">متابعة</button></form></div>`;
  $("#f").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/auth/2fa/step-up", { method: "POST", body: { code: e.target.code.value } }); boot(); } catch (er) { toast(er.message, "err"); } });
}
async function setup2fa() {
  const d = await api("/api/auth/2fa/setup", { method: "POST", body: {} });
  const { qrSvg } = await import("/assets/qr.js");
  root.innerHTML = `<div class="login">${brand()}<h1>فعّل التحقق بخطوتين</h1><p class="muted">إلزامي لكل أعضاء الفريق. امسح الرمز بتطبيق مثل Google Authenticator.</p>
    <div style="background:#fff;padding:10px;border-radius:12px;width:210px;margin:auto">${qrSvg(d.uri)}</div><p style="text-align:center"><a href="${esc(d.uri)}">فتح في تطبيق المصادقة</a><br><code dir="ltr">${esc(d.secret)}</code></p>
    <form class="form" id="f"><label>الرمز<input name="code" inputmode="numeric" maxlength="6" required dir="ltr" autocomplete="one-time-code"></label><button class="btn primary big">تفعيل</button></form></div>`;
  $("#f").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/auth/2fa/enable", { method: "POST", body: { code: e.target.code.value } }); boot(); } catch (er) { toast(er.message, "err"); } });
}

// ------------------------------------------------------------ shell
function shell() {
  const items = NAV.filter((n) => can(n[4]));
  root.innerHTML = `<div class="shell"><aside class="side" aria-label="القائمة">
      <a class="brand" href="/" data-nav><img src="/assets/brand/mark-96.webp" width="38" height="38" alt=""><span><b>سوق بشرى</b><small>لوحة الإدارة</small></span></a>
      ${items.map(([p, t, i, b]) => `<a class="n" href="/${p}" data-nav data-p="${p}">${IC[i]}<span>${t}</span>${b ? `<span class="b" data-b="${b}" hidden></span>` : ""}</a>`).join("")}
      <div class="me"><b>${esc(ME.user.name)}</b><br><small class="muted">${esc(ME.user.role_ar)}</small><br><button class="link" id="out">تسجيل الخروج</button></div>
    </aside><main class="main" id="main"></main></div>
    <nav class="mtab" aria-label="التنقل">${[["", "الرئيسية", "home", null, "overview"], ["review", "المراجعة", "review", "reviews", "content"], ["kyc", "التوثيق", "kyc", "kyc", "kyc"], ["payments", "المال", "money", "money", "finance"], ["more", "المزيد", "more", "more", "overview"]].filter((n) => can(n[4])).map(([p, t, i, b]) => `<a href="/${p}" data-nav data-p="${p}">${IC[i]}<span>${t}</span>${b ? `<span class="b" data-b="${b}" hidden></span>` : ""}</a>`).join("")}</nav>`;
  $("#out").addEventListener("click", async () => { await api("/api/auth/logout", { method: "POST", body: {} }); location.reload(); });
}
function mark() {
  const p = path().split("/")[0];
  $$("[data-p]").forEach((a) => a.toggleAttribute("aria-current", a.dataset.p === p || (p === "refunds" || p === "payouts") && a.dataset.p === "payments" && a.closest(".mtab")));
}
async function refreshBadges() {
  try {
    const b = await api("/api/admin/badges");
    const prev = BADGES;
    BADGES = b;
    b.money = (b.payments || 0) + (b.refunds || 0) + (b.payouts || 0);
    b.more = (b.reports || 0) + (b.tickets || 0);
    $$("[data-b]").forEach((el) => { const n = b[el.dataset.b] || 0; el.hidden = !n; el.textContent = ar(n); el.classList.toggle("red", el.dataset.b === "reviews" && b.reviews_red > 0); });
    const total = (b.reviews || 0) + (b.kyc || 0) + b.money + (b.reports || 0);
    if ("setAppBadge" in navigator) total ? navigator.setAppBadge(total).catch(() => {}) : navigator.clearAppBadge().catch(() => {});
    document.title = `${total ? `(${total}) ` : ""}إدارة سوق بشرى`;
    if (prev.reviews !== undefined && b.reviews > prev.reviews) toast(`📦 ${ar(b.reviews - prev.reviews)} عمل جديد في طابور المراجعة`);
    if (prev.payments !== undefined && b.payments > prev.payments) toast("💳 تحويل جديد بانتظار المطابقة");
  } catch (e) { if (e.status === 401) boot(); }
}
function top(title, extra = "") {
  return `<div class="topbar"><h1>${title}</h1><span class="sp"></span>${extra}<button class="iconbtn" data-lang-toggle aria-label="English / العربية">${document.documentElement.lang === "en" ? "ع" : "EN"}</button><button class="iconbtn" data-theme-cycle aria-label="نهاري / ليلي">${document.documentElement.getAttribute("data-theme") === "light" ? "☾" : "☀"}</button><button class="iconbtn" id="bell" aria-label="الإشعارات">${IC.bell}</button></div>${BADGES.downloadsOff ? '<div class="alert-bar">🛑 التنزيلات متوقفة الآن بمفتاح الطوارئ. <a href="/settings" data-nav>الإعدادات</a></div>' : ""}`;
}
function wireTop() {
  $("#bell")?.addEventListener("click", () => nav("/feed"));
  import("/assets/i18n/client.js").then(({ setLang, setTheme }) => {
    $$("[data-lang-toggle]").forEach((b) => (b.onclick = () => setLang(document.documentElement.lang === "en" ? "ar" : "en")));
    $$("[data-theme-cycle]").forEach((b) => (b.onclick = () => { const light = document.documentElement.getAttribute("data-theme") === "light"; setTheme(light ? "dark" : "light"); b.textContent = light ? "☀" : "☾"; }));
  });
}

async function render() {
  if (!ME) return;
  mark();
  const m = $("#main");
  m.innerHTML = '<div class="spin"></div>';
  const [p0, p1] = path().split("/");
  try {
    const views = { "": overview, review: p1 ? () => reviewOne(p1) : reviewQueue, kyc: p1 ? () => kycOne(p1) : kycQueue, payments, refunds, payouts, reports, items, publishers, support, audit, team, settings, feed, more, collections, prereg, promotions, topups, fraud };
    await (views[p0] || overview)();
    wireTop();
    m.focus?.();
  } catch (e) { m.innerHTML = `${top("خطأ")}<div class="panel"><p>${esc(e.message)}</p></div>`; fail(e); }
}

// ------------------------------------------------------------ overview (the dashboard)
async function overview() {
  if (!can("overview")) return reviewQueue();
  const d = await api(`/api/admin/overview?days=${PERIOD}`);
  const k = d.kpi, s = d.series, pv = d.prev || {};
  const lbl = s.dates.map((x) => dayName(x));
  const group = (arr) => { if (arr.length <= 31) return { v: arr, l: lbl }; const size = Math.ceil(arr.length / 24), v = [], l = []; for (let i = 0; i < arr.length; i += size) { v.push(arr.slice(i, i + size).reduce((a, b) => a + b, 0)); l.push(lbl[i]); } return { v, l }; };
  const sales = group(s.sales), subs = group(s.submissions), dls = group(s.downloads), appr = group(s.approved);
  const periodName = { 7: "الـ٧ أيام السابقة", 30: "الـ٣٠ يوماً السابقة", 90: "الـ٩٠ يوماً السابقة", 365: "السنة السابقة" }[PERIOD];
  const periodBtns = `<div class="period" role="group" aria-label="الفترة">${[[7, "٧ أيام"], [30, "٣٠ يوماً"], [90, "٩٠ يوماً"], [365, "سنة"]].map(([v, t]) => `<button data-per="${v}" aria-pressed="${v === PERIOD}">${t}</button>`).join("")}</div>`;
  const types = { app: "تطبيقات", game: "ألعاب", book: "كتب" };
  const bt = Object.fromEntries(d.byType.map((x) => [x.type, x]));
  // KPI = the number (short, full on hover) + what it is compared to, coloured by meaning.
  const delta = (cur, prev, upIsGood = true, unit = "") => {
    if (!prev && !cur) return `<small class="dl">لا بيانات في ${periodName} للمقارنة</small>`;
    if (!prev) return `<small class="dl">جديد — لا شيء في ${periodName}</small>`;
    const pct = Math.round(((cur - prev) / prev) * 100);
    if (pct === 0) return `<small class="dl">بلا تغيير عن ${periodName}</small>`;
    const good = pct > 0 === upIsGood;
    return `<small class="dl ${good ? "good" : "bad"}" title="${ar(prev)}${unit} في ${periodName}">${pct > 0 ? "▲" : "▼"} ${ar(Math.abs(pct))}٪ عن ${periodName}</small>`;
  };
  const kpi = (v, full, label, sub, cls = "", sp = "") => `<div class="kpi ${cls}"><b title="${full}">${v}</b><span>${label}</span>${sub || ""}${sp}</div>`;
  const red = d.badges.reviews_red;
  const fresh = !k.published && !k.orders && !k.downloads;
  const LAUNCH = { bank: ["أدخل حساب بنكك لاستلام المدفوعات", "الإعدادات"], team: ["أضف عضواً ثانياً للفريق (السحب الكبير يحتاج شخصين)", "الفريق"], publisher: ["وثّق أول ناشر", "التوثيق"], item: ["انشر أول عمل في السوق", "المراجعة"], email: ["فعّل إرسال البريد (Resend) لتصل رموز التأكيد", "الإعدادات"], malware: ["فعّل فحص VirusTotal متعدد المحركات (اختياري)", "الإعدادات"] };
  const todo = (d.launch || []).filter((x) => !x.done);
  const peakLine = (p, unit) => {
    if (!p) return "";
    const days = s.dates.length, total = (unit === "sales" ? s.sales : s.downloads).reduce((a, b) => a + b, 0), avg = total / days;
    const x = avg ? Math.round((p.value / avg) * 10) / 10 : 0;
    return `<p class="why"><span>▲ أعلى يوم:</span> <b>${dayName(p.date)}</b> — <span>${unit === "sales" ? sdg(p.value) : `${ar(p.value)} تنزيل`}</span>${x > 1.5 ? ` <span>(${ar(x)}× متوسط اليوم)</span>` : ""}${p.item ? ` · <span>أكثره من</span> «<span data-no-tr>${esc(p.item)}</span>»${unit === "sales" ? ` <span>بـ ${sdg(p.itemValue)}</span>` : ""}` : ""}</p>`;
  };
  const emptyChart = (msg, url, btn) => `<div class="empty-chart"><p>${msg}</p>${url ? `<a class="btn sm" href="${url}" data-nav>${btn}</a>` : ""}</div>`;
  const allZero = (a) => !a.some((x) => x > 0);
  $("#main").innerHTML = top(`لوحة قيادة سوق بشرى <span class="live">مباشر</span>`, periodBtns) + `
  ${red ? `<a class="alert-bar" href="/review" data-nav>⛔ ${ar(red)} عمل مصنّف «خطر» ينتظر المراجعة</a>` : ""}
  ${k.sla_breached ? `<a class="alert-bar warnbar" href="/review" data-nav>⏰ ${ar(k.sla_breached)} عمل تجاوز مهلة المراجعة (${ar(d.sla_hours)} ساعة)</a>` : ""}
  ${todo.length ? `<section class="panel launch"><h2 class="l">قائمة الإطلاق — ${ar(d.launch.length - todo.length)} من ${ar(d.launch.length)} مكتمل</h2><ul>${d.launch.map((x) => `<li class="${x.done ? "done" : ""}"><span>${x.done ? "✓" : "○"}</span><span>${LAUNCH[x.key][0]}</span>${x.done ? "" : `<a class="btn sm" href="${x.url}" data-nav>${LAUNCH[x.key][1]}</a>`}</li>`).join("")}</ul></section>` : ""}
  <section class="kpis">
    ${kpi(short(k.sales), `${ar(k.sales)} ج.س`, "المبيعات (ج.س)", delta(k.sales, pv.sales, true, " ج.س"), "gold", spark(s.sales))}
    ${kpi(short(k.commission), `${ar(k.commission)} ج.س`, `عمولة المنصة ${ar(d.commission_pct)}٪`, delta(k.commission, pv.commission, true, " ج.س"), "", spark(s.commission))}
    ${kpi(short(k.downloads), ar(k.downloads), "التنزيلات", delta(k.downloads, pv.downloads, true), "", spark(s.downloads))}
    ${kpi(ar(d.badges.reviews), ar(d.badges.reviews), "بانتظار المراجعة", `<small class="dl">${ar(d.badges.scanning)} في الفحص الآلي</small>`, d.badges.reviews ? "warn" : "")}
    ${kpi(k.avg_review_h ? `${ar(Math.round(k.avg_review_h))} س` : "—", k.avg_review_h ? `${ar(Math.round(k.avg_review_h * 10) / 10)} ساعة` : "", "متوسط زمن المراجعة", k.avg_review_h ? delta(k.avg_review_h, pv.avg_review_h, false, " ساعة") : `<small class="dl">الهدف ≤ ${ar(d.sla_hours)} ساعة</small>`, k.avg_review_h > d.sla_hours ? "bad" : "")}
  </section>
  <section class="dash">
    <div class="col c1">
      <div class="panel"><div class="lst-h">طوابير العمل الآن</div><ul class="lst">
        ${[["review", "مراجعة الأعمال", d.badges.reviews, "content"], ["kyc", "توثيق الناشرين", d.badges.kyc, "kyc"], ["payments", "مطابقة التحويلات", d.badges.payments, "finance"], ["refunds", "طلبات الاسترداد", d.badges.refunds, "finance"], ["payouts", "طلبات السحب", d.badges.payouts, "finance"], ["reports", "البلاغات", d.badges.reports, "reports"], ["support", "تذاكر الدعم", d.badges.tickets, "support"]].filter((x) => can(x[3])).map(([h, t, n]) => `<li><a href="/${h}" data-nav>${t}</a><span>${ar(n || 0)}</span></li>`).join("")}
      </ul></div>
      <div class="panel"><div class="lst-h">المنصة</div><ul class="lst">
        <li><a href="/items" data-nav>أعمال منشورة</a><span>${ar(k.published)} <small class="muted">(+${ar(k.published_new)})</small></span></li>
        <li><a href="/publishers" data-nav>ناشرون موثّقون</a><span>${ar(k.publishers)} <small class="muted">(+${ar(k.publishers_new)})</small></span></li>
        <li><a>مستخدمون</a><span>${ar(k.users)} <small class="muted">(+${ar(k.users_new)})</small></span></li>
        <li><a>إصدارات مُرسلة</a><span>${ar(k.submissions)}</span></li>
        <li><a href="/payouts" data-nav>أرصدة معلّقة</a><span title="${ar(k.held)} ج.س">${short(k.held)} ج.س</span></li>
        <li><a>مسحوب للناشرين</a><span title="${ar(k.paid_out)} ج.س">${short(k.paid_out)} ج.س</span></li>
        <li><a href="/refunds?status=approved" data-nav>مسترد</a><span title="${ar(k.refunded)} ج.س">${short(k.refunded)} ج.س</span></li>
      </ul></div>
    </div>
    <div class="col">
      <div class="panel"><h2>قرارات المراجعة</h2>${(d.decisions.approved || 0) + (d.decisions.changes || 0) + (d.decisions.rejected || 0) + (d.decisions.auto || 0)
        ? hbars([{ label: "قُبل", value: d.decisions.approved || 0, color: "#f2c230" }, { label: "طُلب تعديل", value: d.decisions.changes || 0 }, { label: "رُفض", value: d.decisions.rejected || 0 }, { label: "رفض آلي", value: d.decisions.auto || 0 }].sort((a, b) => b.value - a.value), { fmt: (n) => ar(n) })
        : emptyChart("لا قرارات بعد في هذه الفترة", "/review", "طابور المراجعة")}</div>
      <div class="panel"><h2>التنزيلات حسب العمل</h2>${d.top.downloads.length ? hbars(d.top.downloads.map((x) => ({ label: x.title, value: x.n })), { fmt: (n) => ar(n) }) : emptyChart("لا تنزيلات بعد — تظهر هنا فور نشر أول عمل", "/review", "انشر أول عمل")}</div>
    </div>
    <div class="col">
      <div class="panel"><h2>نتيجة الفحص الآلي</h2>${(d.risk.green || 0) + (d.risk.yellow || 0) + (d.risk.red || 0) ? donut([{ label: "سليم", value: d.risk.green, color: "#2fcf8a" }, { label: "ملاحظات", value: d.risk.yellow, color: "#8d90b3" }, { label: "خطر", value: d.risk.red, color: "#ff5d6c" }]) : emptyChart("لم يُفحص أي إصدار في هذه الفترة")}
        <p class="why">الأحمر وحده يحتاج انتباهك؛ الأخضر سليم، والرمادي ملاحظات يراها المراجع.</p></div>
      <div class="panel"><h2>المبيعات حسب النوع (ج.س)</h2>${["app", "game", "book"].some((t) => bt[t]?.sales) ? vbars(["app", "game", "book"].map((t) => ({ label: types[t], value: bt[t]?.sales || 0 }))) : emptyChart("لا مبيعات مدفوعة بعد في هذه الفترة")}
        <div class="legend">${["app", "game", "book"].map((t) => `<span>${types[t]}: ${ar(bt[t]?.items || 0)} عمل • ${ar(bt[t]?.downloads || 0)} تنزيل</span>`).join("")}</div></div>
    </div>
    <div class="col c4">
      <div class="panel"><h2>المبيعات اليومية (ج.س)</h2>${allZero(sales.v) ? emptyChart("لا مبيعات في هذه الفترة بعد. تبدأ بعد أول تحويل تؤكده", "/payments", "مطابقة المدفوعات") : area(sales.v, sales.l) + peakLine(d.peaks?.sales, "sales")}</div>
      <div class="panel"><h2>الأعمال المُرسلة</h2>${allZero(subs.v) ? emptyChart("لم يُرسل أي عمل في هذه الفترة") : area(subs.v, subs.l, { color: "#f2c230", name: "مُرسلة" })}
        <h2 style="margin-top:10px">الأعمال المقبولة</h2>${allZero(appr.v) ? emptyChart("لم يُقبل أي عمل في هذه الفترة") : area(appr.v, appr.l, { color: "#2fcf8a", h: 120, name: "مقبولة" })}</div>
      <div class="panel"><h2>التنزيلات اليومية</h2>${allZero(dls.v) ? emptyChart("لا تنزيلات في هذه الفترة") : area(dls.v, dls.l, { color: "#f2c230" }) + peakLine(d.peaks?.downloads, "downloads")}</div>
    </div>
  </section>
  <section class="dash" style="grid-template-columns:repeat(auto-fit,minmax(300px,1fr));margin-top:12px">
    <div class="panel"><h2 class="l">أقدم الأعمال في الطابور</h2>${d.queue.length ? d.queue.map((q) => { const l = left(q.due_at); return `<a class="qrow" href="/review/${q.id}" data-nav><span class="pill ${RISK_AR[q.risk]?.[0] || "mute"}">${RISK_AR[q.risk]?.[1] || "—"}</span><span><b title="${esc(q.title)}">${esc(q.title)}</b><small>${esc(q.store_name)} • ${TYPE_AR[q.type]}</small></span><span class="sla ${l.late ? "late" : l.ratio < 12 * 3600e3 ? "soon" : "ok"}">${l.text}</span></a>`; }).join("") : '<p class="muted">الطابور فارغ — لا أعمال تنتظرك الآن.</p>'}</div>
    <div class="panel"><h2 class="l">أكثر ما يكشفه الفحص الآلي</h2>${d.findings.length ? hbars(d.findings.map((f) => ({ label: FCODE[f.code] || f.code, value: f.n, color: f.level === "red" ? "#ff5d6c" : "#7b7ea3" })), { fmt: (n) => ar(n) }) + '<p class="why">الأحمر: يمنع النشر غالباً. الرمادي: يراجعه الإنسان.</p>' : emptyChart("لا ملاحظات فحص في هذه الفترة")}</div>
    <div class="panel"><h2 class="l">الأعلى إيراداً (ج.س)</h2>${d.top.revenue.length ? hbars(d.top.revenue.map((x) => ({ label: x.title, value: x.v })), { full: (v) => `${ar(v)} ج.س` }) : emptyChart("لا مبيعات مدفوعة بعد")}</div>
    <div class="panel"><h2 class="l">آخر الأحداث <a href="/feed" data-nav class="small" style="float:inline-end">الكل</a></h2><ul class="feed">${d.feed.map(feedLi).join("") || '<li class="muted">لا أحداث بعد</li>'}</ul></div>
  </section>`;
  $$("[data-per]").forEach((b) => b.addEventListener("click", () => { PERIOD = Number(b.dataset.per); localStorage.setItem("period", PERIOD); overview().then(wireTop); }));
}
// "15 Dec 2026"-style dates: the month is a word, never 12/08.
function dayName(iso) { return new Date(iso + "T12:00:00Z").toLocaleDateString(document.documentElement.lang === "en" ? "en-GB" : "ar-EG", { day: "numeric", month: "short" }); }
const FCODE = { critical_perms: "أذونات حساسة", combo: "تركيبة أذونات خطرة", cleartext: "اتصال غير مشفّر", old_target: "أندرويد قديم", exported: "مكوّنات مكشوفة", secret: "مفتاح سري مكشوف", dynamic_code: "تحميل كود ديناميكي", debuggable: "نسخة تطوير", debug_cert: "توقيع تطوير", cert_changed: "توقيع مختلف", pirated_copy: "اشتباه قرصنة", malware: "برمجية ضارة", not_apk: "ليس APK", not_pdf: "ليس PDF", javascript: "JavaScript في PDF", js: "JavaScript في PDF", launch: "تشغيل برامج", version_not_higher: "إصدار غير أعلى", bad_host: "اتصال مريب", nested: "ملفات مخفية", av_flag: "اشتباه مضاد فيروسات", v1_only: "توقيع v1 فقط", old_min: "حد أدنى قديم", exec_su: "أوامر جذر", truncated: "ملف تالف", unsigned: "غير موقّع", package_changed: "حزمة مختلفة", package_taken: "حزمة مسجلة", blocked_file: "ملف محظور", blocked_cert: "شهادة محظورة", no_package: "بلا حزمة", scan_error: "خطأ فحص", embeddedfile: "ملفات مضمّنة", autorun: "تشغيل تلقائي" };
function feedLi(f) {
  const ico = (f.title.match(/^\p{Extended_Pictographic}/u) || [])[0] || { "submission.new": "📦", "submission.red": "⛔", "kyc.new": "🪪", "payment.new": "💳", "refund.new": "↩️", "payout.new": "🏦", "report.new": "🚩", "report.security": "🛑", "ticket.new": "💬" }[f.kind] || "•";
  return `<li><span class="ico">${ico}</span><a href="${esc(f.url || "#")}" data-nav style="color:inherit"><b>${esc(f.title.replace(/^\p{Extended_Pictographic}\s*/u, ""))}</b><small>${esc(f.body || "")} • ${ago(f.created_at)}</small></a></li>`;
}

// ------------------------------------------------------------ reviews
const RTABS = [["human_review", "بانتظار المراجعة"], ["scanning", "في الفحص الآلي"], ["changes_requested", "مطلوب تعديل"], ["auto_rejected", "رفض آلي"], ["approved", "منشورة"], ["rejected", "مرفوضة"]];
async function reviewQueue() {
  const stage = new URLSearchParams(location.search).get("stage") || "human_review";
  const d = await api(`/api/admin/reviews?stage=${stage}`);
  $("#main").innerHTML = top("مراجعة الأعمال") + `<nav class="tabs">${RTABS.map(([k, t]) => `<a href="/review?stage=${k}" data-nav${k === stage ? ' aria-current="page"' : ""}>${t}${k === "human_review" && BADGES.reviews ? `<span class="c">(${ar(BADGES.reviews)})</span>` : ""}</a>`).join("")}</nav>
    ${stage === "human_review" ? `<p class="muted small">مرتبة: الأخطر أولاً ثم الأقدم. المهلة المعلنة ${ar(d.sla_hours)} ساعة. لا يمكنك مراجعة عمل تملكه.</p>` : ""}
    <div class="cards">${d.items.map((v) => { const l = left(v.due_at); return `<a class="qc ${v.risk || ""}" href="/review/${v.id}" data-nav>${v.icon ? `<img src="${esc(v.icon)}" alt="">` : `<span class="ph">${esc((v.title || "?").slice(0, 1))}</span>`}
      <span><b>${esc(v.title)}</b><small>${esc(v.store)} • ${TYPE_AR[v.type]} • ${v.update ? `تحديث #${ar(v.seq)}` : "عمل جديد"} • ${size(v.size)} • ${money(v.price)}</small>
      <span class="meta">${v.risk ? `<span class="pill ${RISK_AR[v.risk][0]}">${RISK_AR[v.risk][1]}</span>` : ""}${v.newPublisher ? '<span class="pill info">ناشر جديد — مراجعة أعمق</span>' : ""}${v.claimed_name ? `<span class="pill mute">يراجعه ${esc(v.claimed_name)}</span>` : ""}${v.reason && stage !== "human_review" ? `<span class="pill mute">${esc(v.reason.slice(0, 60))}</span>` : ""}</span></span>
      <span style="text-align:end">${stage === "human_review" ? `<span class="sla ${l.late ? "late" : l.ratio < 12 * 3600e3 ? "soon" : "ok"}">${l.text}</span>` : ""}<br><small class="muted">${ago(v.submitted_at)}</small></span></a>`; }).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا شيء هنا 🎉</p></div>'}</div>`;
}

async function reviewOne(vid) {
  const d = await api(`/api/admin/reviews/${vid}`);
  const v = d.version, it = d.item, p = d.publisher, m = v.meta, sc = v.scan || {};
  const isBook = it.type === "book";
  const findings = (sc.findings || []);
  const cnt = (lvl) => findings.filter((f) => f.level === lvl).length;
  const canDecide = v.stage === "human_review" && !p.isMe;
  const mine = v.claimedBy === ME.user.id;
  const cl = v.checklist || {};
  const verdictTxt = { green: "سليم — لم يُكتشف ما يقلق", yellow: "ملاحظات تحتاج انتباهك", red: "خطر — راجع بعناية شديدة" }[v.risk] || "لم يُفحص بعد";
  $("#main").innerHTML = top(`<a href="/review" data-nav class="muted" style="font-size:14px">← الطابور</a> مراجعة: ${esc(m.title || it.title)}`) + `
  <div class="ws">
    <div style="display:grid;gap:12px;min-width:0">
      <div class="panel"><div class="rhead">${m.iconUrl ? `<img src="${esc(m.iconUrl)}" alt="">` : '<span class="ph"></span>'}<div><h2 class="l" style="margin:0;font-size:18px">${esc(m.title || it.title)}</h2>
        <p class="muted" style="margin:2px 0">${TYPE_AR[it.type]} • ${esc(p.store)} • ${it.publishedAt ? `تحديث #${ar(v.seq)}` : "عمل جديد"} • ${money(m.price)}</p>
        <span class="pill ${STAGE_AR[v.stage][0]}">${STAGE_AR[v.stage][1]}</span> ${v.claimedBy ? `<span class="pill mute">${mine ? "أنت تراجعه" : "مستلَم"}</span>` : ""}</div></div>
        ${v.changes && v.changes.length ? `<p class="note small" style="margin-top:10px"><b>تغييرات عن المنشور:</b> ${v.changes.map(([k, a, b]) => `${esc(k)}: ${esc(a)} ← ${esc(b)}`).join(" • ")}</p>` : ""}</div>
      ${isBook && sc.kind === "pdf" ? '<div class="panel" id="plag"><h2 class="l">فحص الانتحال</h2><p class="muted small">جارٍ التحقق…</p></div>' : ""}
      <div class="panel"><h2 class="l">نتيجة الفحص الآلي</h2>
        <div class="verdict ${v.risk || ""}">${v.risk === "red" ? "⛔" : v.risk === "yellow" ? "⚠️" : "✅"} ${verdictTxt} <span class="sp" style="flex:1"></span><small>${ar(cnt("red"))} خطر • ${ar(cnt("yellow"))} تنبيه • ${date(v.scannedAt, true)}</small></div>
        <ul class="findings" style="margin-top:10px">${findings.map((f) => `<li class="${f.level}">${esc(f.ar)}</li>`).join("") || "<li>لا ملاحظات</li>"}</ul>
        <p style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" id="rescan">إعادة الفحص</button><a class="btn sm" href="/api/admin/reviews/${v.id}/file" download>تنزيل الملف للتجربة على جهاز معزول</a></p></div>
      ${!isBook ? `<div class="panel"><h2 class="l">التوقيع والهوية التقنية</h2><dl class="kv">
        <div><dt>اسم الحزمة</dt><dd dir="ltr">${esc(v.package || "—")} ${it.lockedPackage && v.package && it.lockedPackage !== v.package ? '<span class="pill red">مختلف!</span>' : it.lockedPackage ? '<span class="pill ok">مطابق</span>' : '<span class="pill info">أول اعتماد يقفله</span>'}</dd></div>
        <div><dt>الإصدار</dt><dd>${esc(v.versionName || "—")} (${ar(v.versionCode)})${d.previous ? ` <small class="muted">السابق ${esc(d.previous.versionName)} (${ar(d.previous.versionCode)})</small>` : ""}</dd></div>
        <div><dt>أندرويد</dt><dd>min ${ar(v.minSdk)} • target ${ar(v.targetSdk)}</dd></div>
        <div><dt>الحجم</dt><dd>${size(v.size)}</dd></div>
        <div style="grid-column:1/-1"><dt>بصمة التوقيع ${it.lockedCert ? (it.lockedCert === v.cert ? '<span class="pill ok">مطابقة للمعتمد</span>' : '<span class="pill red">مختلفة عن المعتمد</span>') : ""}</dt><dd class="hash">${esc(v.cert || "—")}</dd></div>
        ${sc.signing?.cert?.subject ? `<div style="grid-column:1/-1"><dt>صاحب الشهادة</dt><dd dir="ltr">${esc(Object.entries(sc.signing.cert.subject).map(([a, b]) => `${a}=${b}`).join(", "))} • ${esc((sc.signing.schemes || []).join("/"))} • حتى ${esc(sc.signing.cert.notAfter || "")}</dd></div>` : ""}
        <div style="grid-column:1/-1"><dt>بصمة الملف SHA-256</dt><dd class="hash">${esc(v.sha256 || "—")}</dd></div></dl></div>
      <div class="panel"><h2 class="l">الأذونات (${ar(v.permissions.length)}) ${v.removedPerms.length ? `<small class="muted">أُزيل ${ar(v.removedPerms.length)}</small>` : ""}</h2><div style="display:grid;gap:5px">${v.permissions.map((x) => `<div class="perm ${x.level}"><span>${esc(x.ar)} ${x.added ? '<span class="new">جديد في هذا الإصدار</span>' : ""}</span><code>${esc(x.short)}</code></div>`).join("") || '<p class="muted">لا أذونات</p>'}</div></div>
      <div class="panel"><h2 class="l">ما في داخل الكود</h2><dl class="kv"><div><dt>مكتبات تتبّع/إعلانات</dt><dd>${(sc.trackers || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("") || "لا شيء"}</dd></div>
        <div><dt>مكتبات أصلية</dt><dd dir="ltr">${esc((sc.native || []).join(", ") || "—")}</dd></div><div><dt>مكوّنات</dt><dd>${sc.manifest ? `${ar(sc.manifest.counts.activities)} نشاط • ${ar(sc.manifest.counts.services)} خدمة • ${ar(sc.manifest.counts.receivers)} مستقبِل` : "—"}</dd></div>
        <div style="grid-column:1/-1"><dt>نطاقات يتصل بها</dt><dd dir="ltr" style="font-size:12px">${esc((sc.hosts || []).join(" · ") || "—")}</dd></div>
        ${sc.virustotal ? `<div><dt>VirusTotal</dt><dd>${sc.virustotal.engines ? `${ar(sc.virustotal.malicious)} ضار / ${ar(sc.virustotal.engines)}` : esc(sc.virustotal.status)}</dd></div>` : ""}</dl></div>`
      : `<div class="panel"><h2 class="l">الملف</h2><dl class="kv"><div><dt>PDF</dt><dd>${esc(sc.version || "—")} • ${sc.pages ? ar(sc.pages) + " صفحة (تقديري)" : "عدد الصفحات غير معروف"}</dd></div><div><dt>الحجم</dt><dd>${size(v.size)}</dd></div><div><dt>روابط داخلية</dt><dd>${ar(sc.uris || 0)}</dd></div><div style="grid-column:1/-1"><dt>SHA-256</dt><dd class="hash">${esc(v.sha256 || "")}</dd></div></dl>
        ${m.book ? `<dl class="kv" style="margin-top:10px">${Object.entries({ المؤلف: m.book.author, الناشر: m.book.publisher, السنة: m.book.year, الصفحات: m.book.pages, ISBN: m.book.isbn, المصدر: m.book.source }).filter(([, x]) => x).map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join("")}</dl>` : ""}</div>`}
      <div class="panel"><h2 class="l">المحتوى المعروض للجمهور</h2>${m.summary ? `<p><b>${esc(m.summary)}</b></p>` : ""}<div style="white-space:pre-wrap;max-height:260px;overflow:auto;color:#d6d8f0">${esc(m.description || "")}</div>
        ${m.shotUrls?.length ? `<div class="shots" style="margin-top:10px">${m.shotUrls.map((u) => `<img src="${esc(u)}" alt="">`).join("")}</div>` : ""}
        ${m.video ? `<p><a href="https://youtu.be/${esc(m.video)}" target="_blank" rel="noopener">فيديو يوتيوب ↗</a></p>` : ""}
        ${!isBook ? `<p class="small">إفصاحات: ${Object.entries({ ads: "إعلانات", iap: "مشتريات", internet: "إنترنت", account: "حساب" }).map(([k2, t]) => `<span class="tag">${t}: ${m.disclosures?.[k2] ? "نعم" : "لا"}</span>`).join("")} ${m.disclosures?.data ? `<br>البيانات: ${esc(m.disclosures.data)}` : ""}</p>` : ""}
        <p class="small muted">العمر ${esc(m.age || "4+")} • ${v.releaseNotes ? `ملاحظات الإصدار: ${esc(v.releaseNotes)}` : ""}</p></div>
    </div>
    <div class="stick">
      <div class="panel"><h2 class="l">الناشر</h2><dl class="kv"><div><dt>المتجر</dt><dd>${esc(p.store)} <span class="pill ${p.level >= 2 ? "ok" : "bad"}">مستوى ${ar(p.level)}</span></dd></div><div><dt>الاسم القانوني</dt><dd>${esc(p.legalName || "—")}</dd></div>
        <div><dt>موثّق منذ</dt><dd>${date(p.verifiedAt)}</dd></div><div><dt>سجل الأعمال</dt><dd>${ar(p.stats.approved || 0)} مقبول • ${ar(p.stats.rejected || 0)} مرفوض</dd></div><div><dt>بلاغات</dt><dd>${ar(p.reports)}</dd></div><div><dt>البلد</dt><dd>${esc(p.country || "—")}</dd></div></dl></div>
      <div class="panel"><h2 class="l">إثبات الملكية</h2><dl class="kv">${v.ownership.playUrl ? `<div style="grid-column:1/-1"><dt>Google Play</dt><dd><a href="${esc(v.ownership.playUrl)}" target="_blank" rel="noopener" dir="ltr">${esc(v.ownership.playUrl)}</a></dd></div>` : ""}
        ${v.ownership.repoUrl ? `<div style="grid-column:1/-1"><dt>المستودع</dt><dd><a href="${esc(v.ownership.repoUrl)}" target="_blank" rel="noopener" dir="ltr">${esc(v.ownership.repoUrl)}</a></dd></div>` : ""}${v.ownership.siteUrl ? `<div style="grid-column:1/-1"><dt>الموقع</dt><dd><a href="${esc(v.ownership.siteUrl)}" target="_blank" rel="noopener" dir="ltr">${esc(v.ownership.siteUrl)}</a></dd></div>` : ""}
        ${v.ownership.rights ? `<div><dt>نوع الحق</dt><dd>${esc(v.ownership.rights)}</dd></div>` : ""}</dl>${v.ownership.note ? `<p style="white-space:pre-wrap">${esc(v.ownership.note)}</p>` : ""}${v.ownership.assets ? `<p class="small muted">الأصول: ${esc(v.ownership.assets)}</p>` : ""}
        ${(v.ownership.proofUrls || []).map((u, i) => `<a href="${u}" target="_blank" class="btn sm">مستند ${ar(i + 1)}</a>`).join(" ")}
        ${v.declaration ? `<p class="small muted">الإقرار وُقّع ${date(v.declaration.at, true)} من IP ${esc(v.declaration.ip)}${v.declaration.newPublisher ? " • <b>ناشر جديد: مراجعة أعمق</b>" : ""}</p>` : ""}</div>
      ${canDecide ? `<div class="panel"><h2 class="l">قائمة المراجعة ${v.claimedBy && !mine ? '<span class="pill warn">مستلَم من مراجع آخر</span>' : ""}</h2>
        ${!v.claimedBy ? '<button class="btn primary" id="claim" style="width:100%;margin-bottom:10px">استلام المراجعة</button>' : mine ? '<button class="link" id="release">إعادة للطابور</button>' : ""}
        <div class="chk">${d.checklist.map(([k2, t]) => `<label><input type="checkbox" data-ck="${k2}" ${cl[k2] ? "checked" : ""}><span>${esc(t)}</span></label>`).join("")}</div>
        <div class="decide" style="margin-top:12px"><button class="btn ok" data-dec="approve">✓ قبول ونشر</button><button class="btn" data-dec="changes">طلب تعديل</button><button class="btn danger" data-dec="reject">✕ رفض</button></div></div>` : p.isMe ? '<div class="panel"><p class="note">هذا عملك — لا يمكنك مراجعته (فصل المهام).</p></div>' : ""}
      <div class="panel"><h2 class="l">السجل</h2><ul class="tl">${d.timeline.map((t) => `<li><b>${esc(t.actor || "النظام")}</b> — ${esc(ACT[t.action] || t.action)} <small>${ago(t.created_at)}</small></li>`).join("")}</ul>
        ${d.history.length > 1 ? `<h3 style="margin-top:12px">الإصدارات</h3><ul class="tl">${d.history.map((h) => `<li>${h.id === v.id ? "<b>هذا</b> — " : ""}#${ar(h.seq)} ${esc(h.version_name || "")} <span class="pill ${STAGE_AR[h.stage][0]}">${STAGE_AR[h.stage][1]}</span>${h.cert_sha256 && v.cert && h.cert_sha256 !== v.cert ? ' <span class="pill red">توقيع مختلف</span>' : ""}</li>`).join("")}</ul>` : ""}</div>
    </div>
  </div>`;
  $("#rescan")?.addEventListener("click", async (e) => { e.target.disabled = true; try { const r = await api(`/api/admin/reviews/${vid}/rescan`, { method: "POST", body: {} }); toast(`أُعيد الفحص: ${RISK_AR[r.risk]?.[1] || ""}`, "ok"); reviewOne(vid); } catch (er) { fail(er); e.target.disabled = false; } });
  if ($("#plag")) plagiarism(vid, $("#plag"));
  $("#claim")?.addEventListener("click", async () => { try { await api(`/api/admin/reviews/${vid}/claim`, { method: "POST", body: {} }); reviewOne(vid); } catch (er) { fail(er); } });
  $("#release")?.addEventListener("click", async () => { try { await api(`/api/admin/reviews/${vid}/claim`, { method: "POST", body: { release: true } }); reviewOne(vid); } catch (er) { fail(er); } });
  $$("[data-ck]").forEach((c) => c.addEventListener("change", async () => { try { await api(`/api/admin/reviews/${vid}/checklist`, { method: "POST", body: { key: c.dataset.ck, value: c.checked } }); } catch (er) { c.checked = !c.checked; fail(er); } }));
  $$("[data-dec]").forEach((b) => b.addEventListener("click", () => decide(vid, b.dataset.dec, v, isBook)));
}
const TEMPLATES = {
  changes: ["اللقطات لا تطابق التطبيق الفعلي. ارفع لقطات حقيقية من الإصدار المرسل.", "الوصف يحتاج توضيحاً لما يفعله التطبيق فعلاً وأذوناته الحساسة.", "أضف إفصاحاً صحيحاً عن الإعلانات/المشتريات/الحاجة للإنترنت.", "دليل الملكية غير كافٍ. أضف رابط Google Play بنفس الحزمة أو مستودع الكود.", "الفئة أو التصنيف العمري غير صحيح."],
  reject: ["محتوى مقرصن أو لا يملك الناشر حقوقه.", "سلوك خفي أو أذونات غير مبررة بوظيفة التطبيق.", "التطبيق لا يعمل على جهاز الاختبار.", "محتوى ممنوع وفق سياسة المحتوى.", "أخطاء في نص ديني دون بيان مصدر معتمد."],
};
async function decide(vid, dec, v, isBook) {
  const title = { approve: "قبول ونشر", changes: "طلب تعديل من الناشر", reject: "رفض العمل" }[dec];
  const tpl = TEMPLATES[dec] || [];
  const r = await dialog({ title, okClass: dec === "approve" ? "ok" : dec === "reject" ? "danger" : "primary", ok: title,
    html: `${dec === "approve" && v.risk === "red" ? '<p class="note">⛔ العمل مصنّف خطر. القبول لمدير النظام فقط ويحتاج تبريراً مكتوباً.</p>' : ""}${tpl.length ? `<p class="small muted">قوالب سريعة:</p><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${tpl.map((t) => `<button type="button" class="btn sm" data-tpl="${esc(t)}">${esc(t.slice(0, 38))}…</button>`).join("")}</div>` : ""}`,
    fields: [{ name: "reason", label: dec === "approve" ? "ملاحظة (اختياري)" : "السبب وطريقة الإصلاح (يصل للناشر)", type: "textarea", required: dec !== "approve", min: dec === "approve" ? 0 : 10 }, ...(dec === "approve" ? [{ name: "featured", label: "إبرازه في «المميزة»", type: "checkbox" }] : [])] });
  if (!r) return;
  try { await api(`/api/admin/reviews/${vid}/decide`, { method: "POST", body: { decision: dec, reason: r.reason, featured: r.featured } }); toast(dec === "approve" ? "نُشر العمل وأُبلغ الناشر" : "أُرسل القرار للناشر", "ok"); refreshBadges(); nav("/review"); } catch (er) { fail(er); }
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-tpl]"); if (b) { const ta = b.closest("dialog").querySelector("textarea"); ta.value = (ta.value ? ta.value + "\n" : "") + b.dataset.tpl; ta.focus(); } });
const ACT = { "version.submitted": "أرسل الإصدار", "scan.done": "انتهى الفحص الآلي", "review.claimed": "استلم المراجعة", "review.released": "أعاده للطابور", "review.approved": "قبل ونشر", "review.rejected": "رفض", "review.changes_requested": "طلب تعديل", "review.opened": "فتح المراجعة", "review.file_downloaded": "نزّل الملف للتجربة", "review.rescan": "أعاد الفحص", "version.file_uploaded": "رفع الملف", "version.withdrawn": "سحب الإصدار", "review.proof_opened": "فتح مستند ملكية" };

// ------------------------------------------------------------ KYC
async function kycQueue() {
  const status = new URLSearchParams(location.search).get("status") || "pending";
  const d = await api(`/api/admin/kyc?status=${status}`);
  $("#main").innerHTML = top("توثيق الناشرين") + `<nav class="tabs">${[["pending", "بانتظار القرار"], ["approved", "معتمد"], ["rejected", "مرفوض"]].map(([k, t]) => `<a href="/kyc?status=${k}" data-nav${k === status ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <div class="cards">${d.items.map((k) => { const l = left(k.due_at); return `<a class="qc ${k.flags.length ? "red" : ""}" href="/kyc/${k.id}" data-nav><span class="ph">${k.kind === "payout" ? "🏦" : "🪪"}</span><span><b>${esc(k.name || "")}</b><small>${k.kind === "payout" ? "تغيير وسيلة الاستلام" : k.withPayout ? "هوية + وسيلة استلام" : "هوية ناشر"} • ${esc(k.store || "")} • ${esc(k.country || "")}</small><span class="meta">${k.flags.map((f) => `<span class="pill red">${esc(f)}</span>`).join("")}${k.reason ? `<span class="pill mute">${esc(k.reason.slice(0, 50))}</span>` : ""}</span></span>
      <span style="text-align:end">${status === "pending" ? `<span class="sla ${l.late ? "late" : "ok"}">${l.text}</span><br>` : ""}<small class="muted">${ago(k.created_at)}</small></span></a>`; }).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا طلبات</p></div>'}</div>`;
}
async function kycOne(id) {
  const d = await api(`/api/admin/kyc/${id}`);
  const k = d.case, p = d.publisher || {}, x = k.data;
  const pending = k.status === "pending" && !k.isMe;
  $("#main").innerHTML = top(`<a href="/kyc" data-nav class="muted" style="font-size:14px">← الطابور</a> ${k.kind === "payout" ? "وسيلة استلام" : "توثيق هوية"}: ${esc(x.legalName || x.holder || "")}`) + `
  <div class="ws"><div style="display:grid;gap:12px;min-width:0">
    <div class="panel"><h2 class="l">الصور <small class="muted">مموّهة حتى تضغط عليها — كل فتح يُسجَّل ويُبلَّغ به الناشر</small></h2>
      ${k.filesDeleted ? '<p class="muted">حُذفت الصور وفق سياسة الاحتفاظ.</p>' : `<div class="kycimgs">${k.files.map((f) => `<figure><img data-src="${f.url}" alt="${esc(f.label)}" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'/%3E"><figcaption>${esc(f.label)}</figcaption></figure>`).join("")}</div>`}
      ${k.challenge ? `<p style="margin-top:10px">الرمز المطلوب في السيلفي: <span class="challenge">${esc(k.challenge)}</span></p>` : ""}</div>
    <div class="panel"><h2 class="l">البيانات المُدخلة</h2><dl class="kv">${k.kind === "identity" ? Object.entries({ "الاسم القانوني": x.legalName, "تاريخ الميلاد": x.birthDate, "البلد": x.country, "المدينة": x.city, "العنوان": x.address, "واتساب": x.whatsapp || x.phone, "تلجرام": x.telegram, "نوع الوثيقة": { passport: "جواز سفر", national_id: "بطاقة/رقم وطني", residence: "إقامة" }[k.docType], "آخر 4 أرقام": k.last4, "انتهاء الوثيقة": x.docExpiry, "المتجر": x.storeName }).map(([a, b]) => `<div><dt>${a}</dt><dd${/^[+@\d]/.test(String(b || "")) ? ' dir="ltr" style="text-align:right"' : ""}>${esc(b || "—")}</dd></div>`).join("")
      : Object.entries({ "الوسيلة": x.method, "البنك": x.bankName, "صاحب الحساب": x.holder, "رقم الحساب": x.account, "الاسم في الهوية": x.legalName, "شركة": x.company ? "نعم" : "لا" }).map(([a, b]) => `<div><dt>${a}</dt><dd${/^[+@\d]/.test(String(b || "")) ? ' dir="ltr" style="text-align:right"' : ""}>${esc(b || "—")}</dd></div>`).join("")}</dl>
      ${x.duplicateOf ? '<p class="note">⚠️ نفس الوثيقة معتمدة لحساب آخر — اشتباه حسابات متعددة.</p>' : ""}
      ${x.whatsapp || p.whatsapp ? `<p style="margin-top:8px"><a class="btn sm" href="https://wa.me/${esc(String(x.whatsapp || p.whatsapp).replace(/\D/g, ""))}" target="_blank" rel="noopener">واتساب <bdi dir="ltr">${esc(x.whatsapp || p.whatsapp)}</bdi></a>${x.telegram || p.telegram ? ` <a class="btn sm" href="https://t.me/${esc(String(x.telegram || p.telegram).replace(/^@/, ""))}" target="_blank" rel="noopener">تلجرام <bdi dir="ltr">${esc(x.telegram || p.telegram)}</bdi></a>` : ""}</p>` : ""}
      ${k.kind === "identity" && x.payout ? `<h3 style="margin-top:14px">وسيلة استلام الأرباح (في نفس الطلب)</h3><dl class="kv">${Object.entries({ "الوسيلة": { bankak: "بنكك", bank: "حساب بنكي", wallet: "محفظة" }[x.payout.method], "البنك": x.payout.bankName, "صاحب الحساب": x.payout.holder, "رقم الحساب": x.payout.account }).map(([a, v]) => `<div><dt>${a}</dt><dd>${esc(v || "—")}</dd></div>`).join("")}</dl>
        <p>${x.payout.nameMatch ? '<span class="pill ok">الاسم يطابق الهوية</span>' : '<span class="pill bad">⚠️ اسم الحساب لا يطابق الهوية</span>'}${x.payoutDecision ? ` <span class="pill mute">${x.payoutDecision === "approved" ? "اعتُمدت" : "رُفضت"}</span>` : ""}</p>` : k.kind === "identity" ? '<p class="muted small" style="margin-top:10px">لم يُضف وسيلة استلام (سينشر مجاناً الآن).</p>' : ""}${k.kind === "payout" && !x.nameMatch ? '<p class="note">⚠️ اسم صاحب الحساب لا يطابق اسم الهوية الموثّقة.</p>' : ""}</div>
    <div class="panel"><h2 class="l">ما يتحقق منه المراجع</h2><div class="chk">${(k.kind === "identity" ? ["الوثيقة أصلية، ملونة، كاملة الحواف، وليست صورة شاشة", "الاسم والرقم وتاريخ الانتهاء في الصورة تطابق المُدخل", "لا علامات تلاعب (حواف، خطوط، اختلاف خطوط)", "السيلفي حي، ويظهر الرمز المكتوب بوضوح", "الوجه في السيلفي يطابق صورة الوثيقة", "العمر 18+ واسم المتجر لا ينتحل علامة", ...(x.payout ? ["إثبات الحساب يظهر الاسم ورقم الحساب بوضوح", "اسم صاحب الحساب يطابق الهوية (أو مستند شركة/تفويض)"] : [])] : ["الإثبات يظهر الاسم ورقم الحساب بوضوح", "الاسم مطابق تماماً للهوية الموثّقة (أو مستند شركة/تفويض)", "رقم الحساب في الإثبات يطابق المُدخل"]).map((t) => `<label><input type="checkbox" class="kc"><span>${t}</span></label>`).join("")}</div></div>
  </div><div class="stick">
    <div class="panel"><h2 class="l">الحساب</h2><dl class="kv"><div><dt>المتجر</dt><dd>${esc(p.store || "—")}</dd></div><div><dt>البريد</dt><dd dir="ltr">${esc(p.email || "")}</dd></div><div><dt>عمر الحساب</dt><dd>${ago(p.since)}</dd></div>
      <div><dt>بريد مؤكد / 2FA</dt><dd>${p.emailVerified ? "✓" : "✗"} / ${p.totp ? "✓" : "✗"}</dd></div><div><dt>الموقع</dt><dd dir="ltr">${esc(p.website || "—")}</dd></div></dl>${p.bio ? `<p class="small muted">${esc(p.bio)}</p>` : ""}</div>
    ${d.prior.length ? `<div class="panel"><h2 class="l">طلبات سابقة</h2><ul class="tl">${d.prior.map((q) => `<li>${q.kind === "payout" ? "استلام" : "هوية"} — <span class="pill ${q.status === "approved" ? "ok" : q.status === "rejected" ? "bad" : "mute"}">${esc(q.status)}</span> ${esc(q.reason || "")} <small>${ago(q.created_at)}</small></li>`).join("")}</ul></div>` : ""}
    ${pending ? `<div class="panel"><h2 class="l">القرار</h2><div class="decide" style="grid-template-columns:1fr 1fr"><button class="btn ok" data-k="approve">✓ اعتماد</button><button class="btn danger" data-k="reject">✕ رفض بسبب قابل للإصلاح</button></div></div>` : k.isMe ? '<div class="panel"><p class="note">طلبك أنت — لا تقرر فيه.</p></div>' : `<div class="panel"><p>القرار: <b>${esc(k.status)}</b> ${esc(k.reason || "")} — ${date(k.decided_at, true)}</p></div>`}
  </div></div>`;
  $$(".kycimgs img").forEach((img) => img.addEventListener("click", () => { if (!img.classList.contains("on")) { img.src = img.dataset.src; img.classList.add("on"); } else window.open(img.dataset.src, "_blank"); }));
  $$("[data-k]").forEach((b) => b.addEventListener("click", async () => {
    const ok = b.dataset.k === "approve";
    if (ok && $$(".kc").some((c) => !c.checked)) { if (!(await dialog({ title: "قائمة التحقق غير مكتملة", html: "<p>لم تؤشّر كل البنود. متأكد من الاعتماد؟</p>", ok: "نعم" }))) return; }
    const r = await dialog({ title: ok ? "اعتماد التوثيق" : "رفض التوثيق", okClass: ok ? "ok" : "danger", ok: ok ? "اعتماد" : "رفض",
      ...(ok && k.kind === "identity" && x.payout ? { extra: true } : {}),
      html: !ok ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${["صورة الوثيقة غير واضحة أو مقصوصة الحواف", "الاسم المُدخل لا يطابق الوثيقة", "الوثيقة منتهية الصلاحية", "الرمز غير ظاهر في السيلفي", "السيلفي لا يطابق صورة الوثيقة", "اسم صاحب الحساب لا يطابق الهوية"].map((t) => `<button type="button" class="btn sm" data-tpl="${esc(t)}">${esc(t)}</button>`).join("")}</div>` : "",
      fields: [
        ...(ok && k.kind === "identity" && x.payout ? [{ name: "payout", label: "وسيلة الاستلام", type: "select", options: [["approve", "اعتماد الهوية ووسيلة الاستلام معاً"], ["reject", "اعتماد الهوية فقط ورفض وسيلة الاستلام"]] }, { name: "payoutReason", label: "سبب رفض وسيلة الاستلام (إن رفضتها)", type: "textarea" }] : []),
        { name: "reason", label: ok ? (x.payout && !x.payout.nameMatch ? "سبب قبول اسم حساب لا يطابق الهوية (إن اعتمدته)" : "ملاحظة (اختياري)") : "السبب (يصل للناشر ليصلحه)", type: "textarea", required: !ok, min: ok ? 0 : 10 }] });
    if (!r) return;
    try { await api(`/api/admin/kyc/${id}/decide`, { method: "POST", body: { decision: b.dataset.k, reason: r.reason, payout: r.payout, payoutReason: r.payoutReason } }); toast("سُجّل القرار وأُبلغ الناشر", "ok"); refreshBadges(); nav("/kyc"); } catch (er) { fail(er); }
  }));
}

// ------------------------------------------------------------ money
function moneyTabs(cur) { return `<nav class="tabs">${[["payments", "مطابقة التحويلات", "payments"], ["topups", "شحن المحافظ", null], ["refunds", "الاسترداد", "refunds"], ["payouts", "سحب الأرباح", "payouts"]].map(([k, t, b]) => `<a href="/${k}" data-nav${k === cur ? ' aria-current="page"' : ""}>${t}${BADGES[b] ? `<span class="c">(${ar(BADGES[b])})</span>` : ""}</a>`).join("")}</nav>`; }
async function payments() {
  const status = new URLSearchParams(location.search).get("status") || "awaiting_verification";
  const d = await api(`/api/admin/payments?status=${status}`);
  $("#main").innerHTML = top("مطابقة المدفوعات") + moneyTabs("payments") + `<nav class="tabs">${[["awaiting_verification", "بانتظار المطابقة"], ["needs_review", "تحتاج مراجعة"], ["paid", "مدفوعة"], ["awaiting_payment", "بانتظار التحويل"], ["cancelled", "ملغاة"]].map(([k, t]) => `<a href="/payments?status=${k}" data-nav${k === status ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <p class="muted small">قارن في كشف حساب بنكك: <b>رقم العملية</b> و<b>المبلغ</b> و<b>اسم المحوِّل</b> قبل التأكيد. الحساب الرسمي: ${esc(d.bank.account || "—")} (${esc(d.bank.holder || "")}).</p>
    ${d.items.some((o) => o.receipt && !o.ocr && ["awaiting_verification", "needs_review"].includes(o.status)) ? '<p><button class="btn sm" id="readall">قراءة كل الإيصالات آلياً</button> <span class="muted small">تُقرأ الصور على جهازك، ويُرسل للخادم الرقم والمبلغ فقط للمطابقة. القرار لك دائماً.</span></p>' : ""}
    <div class="cards">${d.items.map((o) => `<div class="qc ${o.nameMatch ? "green" : "yellow"}" style="grid-template-columns:1fr auto">
      <span><b>${sdg(o.amount)} — ${esc(o.title)}</b><small>${esc(o.number)} • المشتري ${esc(o.buyer)} • ${ago(o.created_at)}</small>
        <span class="meta"><span class="pill info" dir="ltr">${esc(o.ref || "—")}</span><span class="pill ${o.nameMatch ? "ok" : "warn"}">المحوِّل: ${esc(o.payer || "—")}</span>${o.buyerRefunds ? `<span class="pill warn">${ar(o.buyerRefunds)} استرداد سابق</span>` : ""}${o.buyerPaid ? `<span class="pill mute">${ar(o.buyerPaid)} شراء سابق</span>` : '<span class="pill mute">أول شراء</span>'}${o.note ? `<span class="pill mute">${esc(o.note)}</span>` : ""}</span></span>
      ${o.receipt ? `<div class="ocrbox" data-ocr="${o.id}">${ocrHtml(o)}</div>` : ""}
      <span style="display:grid;gap:6px">${o.receipt ? `<a class="btn sm" href="${o.receipt}" target="_blank">الإشعار</a>${["awaiting_verification", "needs_review"].includes(o.status) ? `<button class="btn sm" data-read="${o.id}">قراءة آلية</button>` : ""}` : ""}${["awaiting_verification", "needs_review"].includes(o.status) ? `<button class="btn sm ok" data-pay="confirm" data-id="${o.id}" data-amt="${o.amount}">تأكيد</button><button class="btn sm" data-pay="reject" data-id="${o.id}">رفض</button>` : ""}</span></div>`).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا شيء</p></div>'}</div>`;
  const readOne = async (oid) => {
    const box = $(`[data-ocr="${oid}"]`), o = d.items.find((x) => x.id === oid);
    if (!box || !o) return;
    box.innerHTML = '<span class="muted small">جارٍ قراءة الإيصال… (أول مرة تحمّل أداة القراءة)</span>';
    try {
      const { readReceipt } = await import("/ocr.js");
      const r = await readReceipt(o.receipt, (m) => { if (m.status === "recognizing text" && box.firstChild) box.firstChild.textContent = `جارٍ القراءة ${ar(Math.round(m.progress * 100))}٪`; });
      const res = await api(`/api/admin/payments/${oid}/ocr`, { method: "POST", body: { refs: r.refs, amounts: r.amounts, confidence: r.confidence } });
      o.ocr = res.ocr;
      box.innerHTML = ocrHtml(o);
    } catch (er) { box.innerHTML = `<span class="pill bad">${esc(er.message)}</span>`; }
  };
  $$("[data-read]").forEach((b) => b.addEventListener("click", () => readOne(b.dataset.read)));
  $("#readall")?.addEventListener("click", async (e) => { e.target.disabled = true; for (const o of d.items) if (o.receipt && !o.ocr && ["awaiting_verification", "needs_review"].includes(o.status)) await readOne(o.id); e.target.disabled = false; });
  $$("[data-pay]").forEach((b) => b.addEventListener("click", async () => {
    const conf = b.dataset.pay === "confirm";
    const oo = d.items.find((x) => x.id === b.dataset.id), oc = oo && oo.ocr;
    const r = await dialog({ title: conf ? "تأكيد استلام التحويل" : "رفض الإثبات", okClass: conf ? "ok" : "danger", ok: conf ? "تأكيد وفتح التنزيل" : "رفض",
      html: conf ? `${oc ? `<p class="small">${oc.refMatch && oc.amountMatch ? "✓ قراءة الإيصال تطابق رقم العملية والمبلغ." : "⚠️ قراءة الإيصال لا تطابق تماماً — تأكد من كشف الحساب."}</p>` : ""}<p class="small muted">أدخل المبلغ كما ظهر في كشف الحساب. أي اختلاف ينقل الطلب لـ«تحتاج مراجعة» دون فتح التنزيل.</p>` : "",
      fields: conf ? [{ name: "received", label: "المبلغ المستلم فعلاً", type: "number", required: true, value: oc && oc.amounts && oc.amounts.length && !oc.amountMatch ? oc.amounts[0] : b.dataset.amt }, { name: "note", label: "ملاحظة داخلية (اختياري)" }] : [{ name: "reason", label: "السبب (يصل للمشتري)", type: "textarea", required: true, min: 10, value: "لم نجد تحويلاً بهذا الرقم والمبلغ في كشف الحساب." }] });
    if (!r) return;
    try { const res = await api(`/api/admin/payments/${b.dataset.id}/decide`, { method: "POST", body: conf ? { decision: "confirm", received: Number(r.received), note: r.note } : { decision: "reject", reason: r.reason } }); toast(res.mismatch ? "المبلغ مختلف — نُقل للمراجعة" : "تم", res.mismatch ? "err" : "ok"); refreshBadges(); payments().then(wireTop); } catch (er) { fail(er); }
  }));
}
// ------------------------------------------------------------ plagiarism (book fingerprints)
async function plagiarism(vid, box) {
  const show = (r) => {
    const top = r.matches && r.matches[0];
    box.innerHTML = `<h2 class="l">فحص الانتحال</h2>${!r.words ? "" : `<p class="muted small">${ar(r.words)} كلمة فُحصت</p>`}
      ${!top ? '<p><span class="pill ok">✓ لا تشابه مع الكتب المنشورة</span></p>' : `<ul class="tl">${r.matches.map((m) => `<li><span class="pill ${m.similarity >= 70 ? "bad" : m.similarity >= 45 ? "warn" : "mute"}">${ar(m.similarity)}٪</span> «${esc(m.title)}» — ${esc(m.store)}${m.samePublisher ? " (الناشر نفسه)" : ""}</li>`).join("")}</ul>
      ${top.similarity >= 70 && !top.samePublisher ? '<p class="note small">⚠️ تشابه عالٍ مع كتاب ناشر آخر: اطلب من الناشر إثبات حقوقه قبل الاعتماد.</p>' : ""}`}
      <button class="btn sm ghost" type="button" data-rerun>إعادة الفحص</button>`;
    $("[data-rerun]", box).addEventListener("click", run);
  };
  async function run() {
    box.innerHTML = '<h2 class="l">فحص الانتحال</h2><p class="muted small">يستخرج النص ويقارنه على جهازك…</p>';
    try {
      const { bookPrint } = await import("/bookprint.js");
      const r = await bookPrint(`/api/admin/reviews/${vid}/file`, (p) => { const s = $(".muted", box); if (s) s.textContent = `استخراج النص ${ar(Math.round(p * 100))}٪`; });
      if (!r.sig) { box.innerHTML = '<h2 class="l">فحص الانتحال</h2><p class="small"><span class="pill warn">نص قليل</span> قد يكون الكتاب صوراً ممسوحة؛ قارنه يدوياً.</p>'; return; }
      show(await api(`/api/admin/reviews/${vid}/print`, { method: "POST", body: r }));
    } catch (e) { box.innerHTML = `<h2 class="l">فحص الانتحال</h2><p class="small"><span class="pill mute">${esc(e.message)}</span> استلم العمل للمراجعة ثم أعد الفحص.</p><button class="btn sm ghost" type="button" data-rerun>إعادة الفحص</button>`; $("[data-rerun]", box).addEventListener("click", run); }
  }
  const prev = (await api(`/api/admin/reviews/${vid}/print`)).print;
  if (prev) show(prev); else run();
}

// ------------------------------------------------------------ wallet top-ups
async function topups() {
  const status = new URLSearchParams(location.search).get("status") || "awaiting_verification";
  const d = await api(`/api/admin/topups?status=${status}`);
  $("#main").innerHTML = top("شحن المحافظ") + moneyTabs("topups") + `<nav class="tabs">${[["awaiting_verification", "بانتظار المطابقة"], ["needs_review", "تحتاج مراجعة"], ["paid", "مؤكدة"], ["awaiting_payment", "بانتظار التحويل"], ["cancelled", "ملغاة"]].map(([k, t]) => `<a href="/topups?status=${k}" data-nav${k === status ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <p class="muted small">شحن المحفظة وبطاقات الهدايا تُطابَق مثل الطلبات: رقم العملية والمبلغ واسم المحوِّل في كشف بنكك.</p>
    <div class="cards">${d.items.map((o) => `<div class="qc ${o.nameMatch ? "green" : "yellow"}" style="grid-template-columns:1fr auto">
      <span><b>${sdg(o.amount)} — ${o.gift ? "بطاقة هدية" : "شحن محفظة"}</b><small>${esc(o.number)} • ${esc(o.buyer)} • ${ago(o.created_at)}</small>
        <span class="meta"><span class="pill info" dir="ltr">${esc(o.ref || "—")}</span><span class="pill ${o.nameMatch ? "ok" : "warn"}">المحوِّل: ${esc(o.payer || "—")}</span>${o.note ? `<span class="pill mute">${esc(o.note)}</span>` : ""}</span>
        ${o.receipt ? `<div class="ocrbox" data-ocr="${o.id}">${ocrHtml(o)}</div>` : ""}</span>
      <span style="display:grid;gap:6px">${o.receipt ? `<a class="btn sm" href="${o.receipt}" target="_blank">الإشعار</a><button class="btn sm" data-read="${o.id}">قراءة آلية</button>` : ""}${["awaiting_verification", "needs_review"].includes(o.status) ? `<button class="btn sm ok" data-tp="confirm" data-id="${o.id}" data-amt="${o.amount}">تأكيد</button><button class="btn sm" data-tp="reject" data-id="${o.id}">رفض</button>` : ""}</span></div>`).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا شيء</p></div>'}</div>`;
  $$("[data-read]").forEach((b) => b.addEventListener("click", async () => {
    const box = $(`[data-ocr="${b.dataset.read}"]`), o = d.items.find((x) => x.id === b.dataset.read);
    box.innerHTML = '<span class="muted small">جارٍ قراءة الإيصال…</span>';
    try { const { readReceipt } = await import("/ocr.js"); const r = await readReceipt(o.receipt); o.ocr = (await api(`/api/admin/topups/${o.id}/ocr`, { method: "POST", body: { refs: r.refs, amounts: r.amounts, confidence: r.confidence } })).ocr; box.innerHTML = ocrHtml(o); } catch (er) { box.innerHTML = `<span class="pill bad">${esc(er.message)}</span>`; }
  }));
  $$("[data-tp]").forEach((b) => b.addEventListener("click", async () => {
    const conf = b.dataset.tp === "confirm";
    const r = await dialog({ title: conf ? "تأكيد الشحن" : "رفض الإثبات", okClass: conf ? "ok" : "danger", ok: conf ? "تأكيد وإضافة الرصيد" : "رفض",
      fields: conf ? [{ name: "received", label: "المبلغ المستلم فعلاً", type: "number", required: true, value: b.dataset.amt }] : [{ name: "reason", label: "السبب (يصل للمستخدم)", type: "textarea", required: true, min: 10, value: "لم نجد تحويلاً بهذا الرقم والمبلغ في كشف الحساب." }] });
    if (!r) return;
    try { const res = await api(`/api/admin/topups/${b.dataset.id}/decide`, { method: "POST", body: conf ? { decision: "confirm", received: Number(r.received) } : { decision: "reject", reason: r.reason } }); toast(res.mismatch ? "المبلغ مختلف — نُقل للمراجعة" : "تم", res.mismatch ? "err" : "ok"); topups().then(wireTop); } catch (er) { fail(er); }
  }));
}

// ------------------------------------------------------------ fraud signals
async function fraud() {
  const d = await api("/api/admin/fraud");
  const L = { red: ["bad", "خطر مرتفع"], yellow: ["warn", "يستحق المتابعة"], green: ["mute", "منخفض"] };
  $("#main").innerHTML = top("مراقبة الاحتيال") + `<p class="muted small">إشارات آلية من آخر 30 يوماً: استرداد متكرر، أرقام عمليات مكررة، مبالغ لا تطابق، إيصالات مستخدمة في طلبات أخرى، حسابات كثيرة من عنوان واحد، أكواد مجانية من حسابات جديدة. <b>هي إشارات وليست أحكاماً</b> — تحقق قبل أي إجراء.</p>
    <div class="kpis"><div class="kpi"><small>خطر مرتفع</small><b>${ar(d.people.filter((x) => x.level === "red").length)}</b></div><div class="kpi"><small>يستحق المتابعة</small><b>${ar(d.people.filter((x) => x.level === "yellow").length)}</b></div><div class="kpi"><small>عناوين مشتركة</small><b>${ar(d.sharedIps.length)}</b></div><div class="kpi"><small>تقييمات سلبية مريبة</small><b>${ar(d.reviewBombs.length)}</b></div></div>
    ${d.people.length ? `<div class="tw"><table class="t"><thead><tr><th>الحساب</th><th>الدرجة</th><th>الإشارات</th><th></th></tr></thead><tbody>${d.people.map((x) => `<tr><td><b>${esc(x.name || "—")}</b><br><small class="muted" dir="ltr">${esc(x.email || "")}</small></td><td><span class="pill ${L[x.level][0]}">${ar(x.score)} • ${L[x.level][1]}</span></td><td style="min-width:190px"><small>${x.signals.map(esc).join("<br>")}</small></td><td><a class="btn sm" href="/audit?actor=${encodeURIComponent(x.id)}" data-nav>السجل</a></td></tr>`).join("")}</tbody></table></div>` : '<div class="panel"><p class="muted" style="text-align:center">✓ لا إشارات احتيال حالياً</p></div>'}
    ${d.reviewBombs.length ? `<div class="panel"><h2 class="l">تقييمات سلبية من حسابات جديدة</h2><ul class="tl">${d.reviewBombs.map((r) => `<li>«${esc(r.title)}»: ${ar(r.n)} تقييم نجمة واحدة من حسابات عمرها أقل من يومين</li>`).join("")}</ul><p class="muted small">راجعها من «البلاغات» أو أخفِها إن ثبت التلاعب.</p></div>` : ""}`;
}

function ocrHtml(o) {
  const r = o.ocr;
  if (!r) return "";
  const pill = (ok, yes, no) => `<span class="pill ${ok ? "ok" : "warn"}">${ok ? "✓" : "✗"} ${ok ? yes : no}</span>`;
  return `<span class="meta">${pill(r.refMatch, "رقم العملية مطابق", `رقم العملية: ${r.refs[0] ? `<span dir="ltr">${esc(r.refs[0])}</span>` : "لم يُقرأ"}`)}${pill(r.amountMatch, `المبلغ ${sdg(o.amount)} مطابق`, `المبلغ المقروء: ${r.amounts[0] ? sdg(r.amounts[0]) : "لم يُقرأ"}`)}${r.dup ? `<span class="pill bad">⚠️ الرقم موجود في ${esc(r.dup)}</span>` : ""}${r.refMatch && r.amountMatch && !r.dup ? '<span class="pill info">مقترح: تأكيد بعد مراجعة كشف الحساب</span>' : ""}</span>`;
}
async function refunds() {
  const status = new URLSearchParams(location.search).get("status") || "open";
  const d = await api(`/api/admin/refunds?status=${status}`);
  const R = { not_working: "لا يعمل على جهازه", not_as_described: "يختلف عن الوصف", damaged: "تالف/ناقص", duplicate: "شراء مكرر", other: "سبب آخر" };
  $("#main").innerHTML = top("الاسترداد") + moneyTabs("refunds") + `<nav class="tabs">${[["open", "مفتوحة"], ["approved", "مقبولة"], ["rejected", "مرفوضة"]].map(([k, t]) => `<a href="/refunds?status=${k}" data-nav${k === status ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <div class="cards">${d.items.map((r) => `<div class="qc" style="grid-template-columns:1fr auto"><span><b>${sdg(r.amount)} — ${esc(r.title)}</b><small>${esc(r.number)} • ${esc(r.buyer)} • ${esc(r.store_name)} • دُفع ${ago(r.paid_at)}</small><span class="meta"><span class="pill warn">${R[r.reason] || esc(r.reason)}</span>${r.buyer_refunds > 1 ? `<span class="pill bad">${ar(r.buyer_refunds)} طلبات استرداد لهذا المشتري</span>` : ""}</span><p class="small" style="margin:6px 0 0">${esc(r.details)}</p>${r.decision ? `<p class="small muted">القرار: ${esc(r.decision)}</p>` : ""}</span>
      ${r.status === "open" ? `<span style="display:grid;gap:6px"><button class="btn sm ok" data-rf="approve" data-id="${r.id}">قبول</button><button class="btn sm danger" data-rf="reject" data-id="${r.id}">رفض</button></span>` : ""}</div>`).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا طلبات</p></div>'}</div>`;
  $$("[data-rf]").forEach((b) => b.addEventListener("click", async () => {
    const ok = b.dataset.rf === "approve";
    const r = await dialog({ title: ok ? "قبول الاسترداد" : "رفض الاسترداد", ok: ok ? "قبول" : "رفض", okClass: ok ? "ok" : "danger", html: ok ? '<p class="small muted">يُلغى الترخيص ويُخصم المبلغ من رصيد الناشر. حوّل المبلغ للمشتري يدوياً.</p>' : "", fields: [{ name: "reason", label: "القرار ومبرره", type: "textarea", required: true, min: 5 }] });
    if (!r) return;
    try { await api(`/api/admin/refunds/${b.dataset.id}/decide`, { method: "POST", body: { decision: b.dataset.rf, reason: r.reason } }); toast("تم", "ok"); refreshBadges(); refunds().then(wireTop); } catch (er) { fail(er); }
  }));
}
async function payouts() {
  const status = new URLSearchParams(location.search).get("status") || "open";
  const d = await api(`/api/admin/payouts?status=${status}`);
  const S = { requested: ["info", "جديد"], approved_once: ["warn", "موافقة أولى"], approved: ["warn", "معتمد — حوّل الآن"], paid: ["ok", "حُوّل"], rejected: ["bad", "مرفوض"] };
  $("#main").innerHTML = top("سحب الأرباح") + moneyTabs("payouts") + `<nav class="tabs">${[["open", "مفتوحة"], ["paid", "محوّلة"], ["rejected", "مرفوضة"]].map(([k, t]) => `<a href="/payouts?status=${k}" data-nav${k === status ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <p class="muted small">المبالغ فوق ${sdg(d.fourEyesAbove)} تحتاج موافقة شخصين مختلفين. لا يمكن اعتماد سحب لنفسك.</p>
    <div class="cards">${d.items.map((x) => `<div class="qc ${x.needsTwo ? "yellow" : ""}" style="grid-template-columns:1fr auto"><span><b>${sdg(x.amount)} — ${esc(x.store_name)}</b><small>${esc(x.method.holder)} • ${esc(x.method.method)} ${esc(x.method.bankName || "")} • <span dir="ltr">${esc(x.method.account)}</span> • ${ago(x.created_at)}</small>
      <span class="meta"><span class="pill ${S[x.status][0]}">${S[x.status][1]}</span>${x.needsTwo ? '<span class="pill warn">شخصان</span>' : ""}${x.a1 ? `<span class="pill mute">١: ${esc(x.a1)}</span>` : ""}${x.a2 ? `<span class="pill mute">٢: ${esc(x.a2)}</span>` : ""}<span class="pill mute">رصيده بعد الحجز ${sdg(x.balance)}</span>${x.recent_refunds ? `<span class="pill bad">${ar(x.recent_refunds)} استرداد خلال 30 يوماً</span>` : ""}${x.paid_ref ? `<span class="pill ok" dir="ltr">${esc(x.paid_ref)}</span>` : ""}</span></span>
      <span style="display:grid;gap:6px">${["requested", "approved_once"].includes(x.status) ? `<button class="btn sm ok" data-po="approve" data-id="${x.id}">موافقة</button>` : ""}${x.status === "approved" ? `<button class="btn sm primary" data-po="paid" data-id="${x.id}">سُجّل التحويل</button>` : ""}${["requested", "approved_once", "approved"].includes(x.status) ? `<button class="btn sm danger" data-po="reject" data-id="${x.id}">رفض</button>` : ""}</span></div>`).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا طلبات</p></div>'}</div>`;
  $$("[data-po]").forEach((b) => b.addEventListener("click", async () => {
    const a = b.dataset.po;
    const r = a === "approve" ? await dialog({ title: "موافقة على السحب", html: "<p>تأكدت من الرصيد ووسيلة الاستلام وعدم وجود نزاعات مفتوحة؟</p>", ok: "موافقة", okClass: "ok" })
      : await dialog({ title: a === "paid" ? "تسجيل التحويل" : "رفض السحب", ok: a === "paid" ? "تسجيل" : "رفض", okClass: a === "paid" ? "primary" : "danger", fields: a === "paid" ? [{ name: "ref", label: "رقم عملية التحويل", required: true, dir: "ltr" }] : [{ name: "reason", label: "السبب", type: "textarea", required: true, min: 10 }] });
    if (!r) return;
    try { await api(`/api/admin/payouts/${b.dataset.id}/decide`, { method: "POST", body: { decision: a, ...r } }); toast("تم", "ok"); refreshBadges(); payouts().then(wireTop); } catch (er) { fail(er); }
  }));
}

// ------------------------------------------------------------ moderation
async function reports() {
  const status = new URLSearchParams(location.search).get("status") || "open";
  const d = await api(`/api/admin/reports?status=${status}`);
  const T = { item: "عمل", review: "تقييم", store: "متجر", copyright: "حقوق ملكية", security: "أمني" };
  $("#main").innerHTML = top("البلاغات") + `<nav class="tabs">${[["open", "مفتوحة"], ["actioned", "اتُّخذ إجراء"], ["dismissed", "مرفوضة"]].map(([k, t]) => `<a href="/reports?status=${k}" data-nav${k === status ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <div class="cards">${d.items.map((r) => `<div class="qc ${r.target_type === "security" ? "red" : r.target_type === "copyright" ? "yellow" : ""}" style="grid-template-columns:1fr auto"><span><b>${T[r.target_type]}: ${esc(r.target_name || r.target_id)}</b><small>${esc(r.reason)} • ${esc(r.reporter || "زائر")} ${r.contact ? `(${esc(r.contact)})` : ""} • ${ago(r.created_at)}</small><p class="small" style="margin:6px 0 0;white-space:pre-wrap">${esc(r.details)}</p>${r.resolution ? `<p class="small muted">${esc(r.resolution)}</p>` : ""}</span>
      ${r.status === "open" ? `<span style="display:grid;gap:6px">${["item", "copyright", "security"].includes(r.target_type) ? `<button class="btn sm danger" data-rp="suspend_item" data-id="${r.id}">إيقاف العمل</button>` : ""}${r.target_type === "review" ? `<button class="btn sm danger" data-rp="hide_review" data-id="${r.id}">إخفاء التقييم</button>` : ""}<button class="btn sm" data-rp="warn" data-id="${r.id}">تنبيه</button><button class="btn sm ghost" data-rp="dismiss" data-id="${r.id}">لا مخالفة</button></span>` : ""}</div>`).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا بلاغات</p></div>'}</div>`;
  $$("[data-rp]").forEach((b) => b.addEventListener("click", async () => {
    const r = await dialog({ title: "معالجة البلاغ", ok: "تنفيذ", okClass: b.dataset.rp === "dismiss" ? "primary" : "danger", fields: [{ name: "reason", label: "القرار (يصل للمبلّغ والناشر عند الإيقاف)", type: "textarea", required: true, min: 5 }] });
    if (!r) return;
    try { await api(`/api/admin/reports/${b.dataset.id}/resolve`, { method: "POST", body: { action: b.dataset.rp, reason: r.reason } }); toast("تم", "ok"); refreshBadges(); reports().then(wireTop); } catch (er) { fail(er); }
  }));
}
async function items() {
  const q = new URLSearchParams(location.search);
  const d = await api(`/api/admin/items?${new URLSearchParams({ q: q.get("q") || "", status: q.get("status") || "" })}`);
  const S = { draft: "mute", in_review: "info", published: "ok", suspended: "bad", removed: "bad" };
  $("#main").innerHTML = top("الأعمال") + `<form class="form" id="sf" style="max-width:none;grid-template-columns:1fr auto auto;display:grid;margin-bottom:12px"><input name="q" placeholder="بحث بالاسم أو الحزمة أو المتجر" value="${esc(q.get("q") || "")}"><select name="status"><option value="">كل الحالات</option>${Object.keys(S).map((s) => `<option${q.get("status") === s ? " selected" : ""}>${s}</option>`).join("")}</select><button class="btn">بحث</button></form>
    <div class="tw"><table class="t"><thead><tr><th>العمل</th><th>المتجر</th><th>الحالة</th><th>الفحص</th><th>التنزيلات</th><th>المبيعات</th><th></th></tr></thead><tbody>${d.items.map((i) => `<tr><td><b>${esc(i.title)}</b><br><small class="muted">${TYPE_AR[i.type]} • ${money(i.price)} ${i.package_name ? `• <span dir="ltr">${esc(i.package_name)}</span>` : ""}</small></td><td>${esc(i.store_name)}</td><td><span class="pill ${S[i.status]}">${esc(i.status)}</span>${i.featured ? ' <span class="pill warn">مميز</span>' : ""}${i.pinned ? ' <span class="pill info">مثبّت</span>' : ""}</td><td>${i.risk ? `<span class="pill ${RISK_AR[i.risk][0]}">${RISK_AR[i.risk][1]}</span>` : "—"}</td><td>${ar(i.downloads)}</td><td>${ar(i.sales)}</td>
      <td style="white-space:nowrap">${i.status === "published" ? `<a class="btn sm" href="${esc(ME.market)}/${i.type}/${esc(i.slug)}" target="_blank">عرض</a> <button class="btn sm" data-fl="${i.id}" data-f="${i.featured}" data-p="${i.pinned}">إبراز</button> <button class="btn sm danger" data-st="suspended" data-id="${i.id}">إيقاف</button>` : i.status === "suspended" ? `<button class="btn sm ok" data-st="published" data-id="${i.id}">إعادة نشر</button> <button class="btn sm danger" data-st="removed" data-id="${i.id}">إزالة نهائية</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); nav(`/items?${new URLSearchParams(Object.fromEntries(new FormData(e.target)))}`); });
  $$("[data-st]").forEach((b) => b.addEventListener("click", async () => {
    const st = b.dataset.st;
    const r = await dialog({ title: { suspended: "إيقاف طارئ للعمل", published: "إعادة النشر", removed: "إزالة نهائية" }[st], okClass: st === "published" ? "ok" : "danger", ok: "تنفيذ",
      html: st !== "published" ? '<p class="small">سيُبلَّغ الناشر وكل من نزّل العمل أو اشتراه فوراً.</p>' : "",
      fields: [{ name: "reason", label: "السبب", type: "textarea", required: true, min: 10 }, ...(st !== "published" ? [{ name: "refund", label: "استرداد تلقائي لكل من اشتراه خلال مدة الحماية", type: "checkbox" }] : [])] });
    if (!r) return;
    try { await api(`/api/admin/items/${b.dataset.id}/status`, { method: "POST", body: { status: st, reason: r.reason, refund: r.refund } }); toast("تم", "ok"); items().then(wireTop); } catch (er) { fail(er); }
  }));
  $$("[data-fl]").forEach((b) => b.addEventListener("click", async () => {
    const r = await dialog({ title: "إبراز العمل", fields: [{ name: "featured", label: "في «المميزة» بالرئيسية", type: "checkbox", value: b.dataset.f === "1" }, { name: "pinned", label: "مثبّت أعلى قسمه", type: "checkbox", value: b.dataset.p === "1" }], ok: "حفظ" });
    if (!r) return;
    try { await api(`/api/admin/items/${b.dataset.fl}/flags`, { method: "POST", body: r }); items().then(wireTop); } catch (er) { fail(er); }
  }));
}
async function publishers() {
  const q = new URLSearchParams(location.search).get("q") || "";
  const d = await api(`/api/admin/publishers?q=${encodeURIComponent(q)}`);
  $("#main").innerHTML = top("الناشرون") + `<form class="form" id="sf" style="max-width:none;grid-template-columns:1fr auto;display:grid;margin-bottom:12px"><input name="q" placeholder="بحث بالمتجر أو البريد أو الاسم" value="${esc(q)}"><button class="btn">بحث</button></form>
    <div class="tw"><table class="t"><thead><tr><th>المتجر</th><th>المستوى</th><th>الحالة</th><th>الأعمال</th><th>الإيراد</th><th>الرصيد</th><th></th></tr></thead><tbody>${d.items.map((p) => `<tr><td><b>${esc(p.store_name)}</b><br><small class="muted" dir="ltr">${esc(p.email)}</small></td><td>${ar(p.level)}</td><td><span class="pill ${p.status === "verified" ? "ok" : p.status === "suspended" ? "bad" : "mute"}">${esc(p.status)}</span></td><td>${ar(p.items)}</td><td>${sdg(p.revenue)}</td><td>${sdg(p.balance)}</td>
      <td style="white-space:nowrap">${can("emergency") ? (p.status === "suspended" ? `<button class="btn sm ok" data-pa="reinstate" data-id="${p.user_id}">إعادة تفعيل</button>` : `<button class="btn sm danger" data-pa="suspend" data-id="${p.user_id}">إيقاف</button>${ME.user.role === "sysadmin" ? ` <button class="btn sm danger" data-pa="ban" data-id="${p.user_id}">حظر</button>` : ""}`) : ""}</td></tr>`).join("")}</tbody></table></div>`;
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); nav(`/publishers?q=${encodeURIComponent(e.target.q.value)}`); });
  $$("[data-pa]").forEach((b) => b.addEventListener("click", async () => {
    const a = b.dataset.pa;
    const r = await dialog({ title: { suspend: "إيقاف المتجر وكل أعماله", ban: "حظر نهائي", reinstate: "إعادة التفعيل" }[a], okClass: a === "reinstate" ? "ok" : "danger", ok: "تنفيذ",
      html: a === "ban" ? '<p class="note">يحظر الحساب ويضيف بصمة الهوية ووسيلة الاستلام لقائمة الحظر.</p>' : "",
      fields: [{ name: "reason", label: "السبب", type: "textarea", required: true, min: 10 }, ...(a === "ban" ? [{ name: "blockCerts", label: "حظر شهادات التوقيع المستخدمة أيضاً (برمجية ضارة متعمدة)", type: "checkbox" }] : [])] });
    if (!r) return;
    try { await api(`/api/admin/publishers/${b.dataset.id}/status`, { method: "POST", body: { action: a, ...r } }); toast("تم", "ok"); publishers().then(wireTop); } catch (er) { fail(er); }
  }));
}
async function support() {
  const status = new URLSearchParams(location.search).get("status") || "open";
  const d = await api(`/api/admin/tickets?status=${status}`);
  $("#main").innerHTML = top("الدعم") + `<nav class="tabs">${[["open", "مفتوحة"], ["answered", "تم الرد"], ["closed", "مغلقة"]].map(([k, t]) => `<a href="/support?status=${k}" data-nav${k === status ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
    <div class="cards">${d.items.map((t) => `<div class="panel"><b>${esc(t.subject)}</b> <small class="muted">${esc(t.name || t.email)} • ${ago(t.updated_at)}</small>${t.messages.map((m) => `<p class="${m.staff ? "note" : ""}" style="white-space:pre-wrap;margin:8px 0"><small class="muted">${m.staff ? "الفريق" : "العميل"} • ${ago(m.created_at)}</small><br>${esc(m.body)}</p>`).join("")}
      <form class="form" data-t="${t.id}" style="max-width:none"><textarea name="body" rows="2" required placeholder="ردك"></textarea><div style="display:flex;gap:8px"><button class="btn sm primary">رد</button><label class="check"><input type="checkbox" name="close"> إغلاق التذكرة</label></div></form></div>`).join("") || '<div class="panel"><p class="muted" style="text-align:center">لا تذاكر</p></div>'}</div>`;
  $$("form[data-t]").forEach((f) => f.addEventListener("submit", async (e) => { e.preventDefault(); try { await api(`/api/admin/tickets/${f.dataset.t}`, { method: "POST", body: { body: f.body.value, close: f.close.checked } }); toast("أُرسل", "ok"); refreshBadges(); support().then(wireTop); } catch (er) { fail(er); } }));
}
async function audit() {
  const q = new URLSearchParams(location.search);
  const d = await api(`/api/admin/audit?${new URLSearchParams({ target: q.get("target") || "", action: q.get("action") || "", actor: q.get("actor") || "" })}`);
  $("#main").innerHTML = top("سجل التدقيق") + `<p class="muted small">سجل لا يُعدَّل ولا يُحذف — حتى مدير النظام لا يستطيع (قيد في قاعدة البيانات).</p>
    <form class="form" id="sf" style="max-width:none;grid-template-columns:1fr 1fr auto;display:grid;margin-bottom:12px"><input name="action" placeholder="الإجراء (مثل review. أو payout.)" value="${esc(q.get("action") || "")}" dir="ltr"><input name="target" placeholder="الهدف (مثل version:...)" value="${esc(q.get("target") || "")}" dir="ltr"><button class="btn">تصفية</button></form>
    <div class="tw"><table class="t"><thead><tr><th>الوقت</th><th>المنفّذ</th><th>الإجراء</th><th>الهدف</th><th>التفاصيل</th><th>IP</th></tr></thead><tbody>${d.items.map((a) => `<tr><td style="white-space:nowrap">${date(a.created_at, true)}</td><td>${esc(a.actor || "النظام")}</td><td dir="ltr">${esc(a.action)}</td><td dir="ltr" style="font-size:12px">${esc(a.target || "")}</td><td style="font-size:12px;max-width:340px;word-break:break-word" dir="auto">${esc(a.details)}</td><td dir="ltr" style="font-size:12px">${esc(a.ip || "")}</td></tr>`).join("")}</tbody></table></div>`;
  $("#sf").addEventListener("submit", (e) => { e.preventDefault(); nav(`/audit?${new URLSearchParams(Object.fromEntries(new FormData(e.target)))}`); });
}
async function team() {
  const d = await api("/api/admin/team");
  $("#main").innerHTML = top("الفريق والصلاحيات") + `<div class="panel" style="margin-bottom:12px"><p class="small muted">فصل المهام: مراجع المحتوى لا يعتمد مالاً، والمدير المالي لا يغيّر محتوى أو توثيقاً. صاحب متجر ناشر لا يأخذ دوراً إدارياً. كل الفريق يلزمه التحقق بخطوتين.</p>
    <form class="form" id="af" style="max-width:none;grid-template-columns:1fr 1fr auto;display:grid"><input name="email" type="email" placeholder="بريد حساب مسجّل" required dir="ltr"><select name="role">${d.roles.map((r) => `<option value="${r.id}">${esc(r.ar)}</option>`).join("")}<option value="user">إزالة من الفريق</option></select><button class="btn primary">تطبيق التغيير</button></form></div>
    <div class="tw"><table class="t"><thead><tr><th>العضو</th><th>الدور</th><th>2FA</th><th>أجهزة الإشعارات</th><th>آخر نشاط</th></tr></thead><tbody>${d.items.map((u) => `<tr><td><b>${esc(u.name)}</b><br><small class="muted" dir="ltr">${esc(u.email)}</small></td><td>${esc(d.roles.find((r) => r.id === u.role)?.ar || u.role)}</td><td>${u.totp_enabled ? '<span class="pill ok">مفعّل</span>' : '<span class="pill bad">غير مفعّل</span>'}</td><td>${ar(u.devices)}</td><td>${ago(u.last_action)}</td></tr>`).join("")}</tbody></table></div>`;
  $("#af").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/admin/team", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); toast("حُدّثت الصلاحيات", "ok"); team().then(wireTop); } catch (er) { fail(er); } });
}

// ------------------------------------------------------------ notifications & settings
async function feed() {
  const d = await api("/api/admin/feed");
  $("#main").innerHTML = top("الإشعارات") + `<div class="panel"><ul class="feed" style="max-height:none">${d.feed.map(feedLi).join("") || '<li class="muted">لا شيء</li>'}</ul></div>`;
}
function more() {
  const links = NAV.filter((n) => can(n[4]) && !["", "review", "kyc"].includes(n[0]));
  $("#main").innerHTML = top("المزيد") + `<div class="more-grid">${links.map(([p, t, i, b]) => `<a href="/${p}" data-nav>${IC[i]}<span>${t}</span>${b && BADGES[b] ? `<span class="pill bad b">${ar(BADGES[b])}</span>` : ""}</a>`).join("")}<a href="/feed" data-nav>${IC.bell}<span>الإشعارات</span></a></div>
    <div class="panel" style="margin-top:12px"><b>${esc(ME.user.name)}</b> — ${esc(ME.user.role_ar)}<br><button class="btn sm ghost" id="out2" style="margin-top:8px">تسجيل الخروج</button></div>`;
  $("#out2").addEventListener("click", async () => { await api("/api/auth/logout", { method: "POST", body: {} }); location.reload(); });
}
async function settings() {
  const [d, dev, ps] = await Promise.all([api("/api/admin/settings"), api("/api/admin/devices"), pushState().catch(() => ({ supported: false }))]);
  const s = d.settings, admin = ME.user.role === "sysadmin";
  const myEvents = Object.entries(ME.events).filter(([, e]) => ME.areas.includes(e.area));
  const cur = dev.items.find((x) => ps.sub && x.endpoint === ps.sub.endpoint);
  const prefs = cur?.prefs || {};
  const installed = matchMedia("(display-mode: standalone)").matches;
  $("#main").innerHTML = top("الإعدادات والطوارئ") + `
  <div class="dash" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
    <div class="panel"><h2 class="l">📱 تطبيق الإدارة على هاتفك</h2>
      ${installed ? '<p><span class="pill ok">مثبّت كتطبيق</span></p>' : '<p class="muted small">على أندرويد: من قائمة Chrome ⋮ اختر «تثبيت التطبيق» أو «إضافة للشاشة الرئيسية». على آيفون: زر المشاركة ← «إضافة إلى الشاشة الرئيسية» (iOS 16.4+ لاستقبال الإشعارات).</p><button class="btn" id="inst" hidden>تثبيت الآن</button>'}
      <h3>الإشعارات الفورية</h3>${!ps.supported ? '<p class="note small">هذا المتصفح لا يدعم الإشعارات. استخدم Chrome على أندرويد أو ثبّت التطبيق على آيفون.</p>' : ps.sub && cur ? `<p><span class="pill ok">مفعّلة على هذا الجهاز</span></p><button class="btn sm" id="ptest">إرسال إشعار تجريبي</button> <button class="btn sm ghost" id="poff">إيقاف على هذا الجهاز</button>` : '<button class="btn primary" id="pon">تفعيل الإشعارات على هذا الجهاز</button>'}
      ${cur ? `<h3 style="margin-top:14px">ما يصلني</h3><div class="chk">${myEvents.map(([k, e]) => `<label><input type="checkbox" data-ev="${k}" ${!(prefs.muted || []).includes(k) ? "checked" : ""}><span>${e.icon} ${esc(EVT[k] || k)}${e.urgent ? ' <span class="pill bad">عاجل</span>' : ""}</span></label>`).join("")}</div>
        <label class="check" style="margin-top:8px"><input type="checkbox" id="quiet" ${prefs.quiet ? "checked" : ""}><span>وضع الهدوء 11 م – 7 ص (العاجل يصل دائماً)</span></label><button class="btn sm" id="psave" style="margin-top:8px">حفظ التفضيلات</button>` : ""}
      <p class="small muted" style="margin-top:10px">أجهزتك المسجّلة: ${ar(dev.items.length)}</p></div>
    <div class="panel"><h2 class="l">🛑 مفتاح الطوارئ</h2><p class="small muted">يوقف كل التنزيلات فوراً (اشتباه برمجية ضارة واسعة أو اختراق). يُسجَّل ويُبلَّغ كل الفريق.</p>
      ${can("emergency") ? `<button class="btn ${BADGES.downloadsOff ? "ok" : "danger"}" id="emg">${BADGES.downloadsOff ? "إعادة تشغيل التنزيلات" : "إيقاف كل التنزيلات الآن"}</button>` : '<p class="muted">لا تملك هذه الصلاحية.</p>'}
      <h3 style="margin-top:16px">قائمة الحظر</h3>${can("emergency") ? '<form class="form" id="bl" style="max-width:none"><select name="kind"><option value="file">بصمة ملف SHA-256</option><option value="cert">بصمة شهادة توقيع</option><option value="package">اسم حزمة</option></select><input name="value" required dir="ltr" placeholder="القيمة"><input name="reason" required placeholder="السبب"><button class="btn sm danger">إضافة للحظر</button></form>' : ""}</div>
    <div class="panel"><h2 class="l">💰 المال والسياسات</h2><form class="form" id="sf" style="max-width:none">
      <label>عمولة المنصة ٪ <small>${s.commission_next ? `مجدولة: ${ar(s.commission_next)}٪ من ${date(Number(s.commission_next_at))}` : "أي تغيير يُجدول تلقائياً بعد 30 يوماً ولا يسري بأثر رجعي"}</small><input name="commission_pct" type="number" min="0" max="40" value="${esc(s.commission_pct)}" ${admin ? "" : "disabled"}></label>
      <label>مدة الرصيد المعلّق (أيام)<input name="hold_days" type="number" min="7" max="60" value="${esc(s.hold_days)}" ${admin ? "" : "disabled"}></label>
      <label>أقل سحب (ج.س)<input name="min_payout" type="number" value="${esc(s.min_payout)}" ${admin ? "" : "disabled"}></label>
      <label>موافقة شخصين فوق (ج.س)<input name="four_eyes_above" type="number" value="${esc(s.four_eyes_above)}" ${admin ? "" : "disabled"}></label>
      <label>مهلة الدفع (ساعات)<input name="order_ttl_hours" type="number" value="${esc(s.order_ttl_hours)}" ${admin ? "" : "disabled"}></label>
      <label>مهلة مراجعة الأعمال (ساعات)<input name="review_sla_hours" type="number" value="${esc(s.review_sla_hours)}" ${admin ? "" : "disabled"}></label>
      <label>أقصى عدد أعمال في المراجعة لكل ناشر<input name="max_open_reviews" type="number" min="1" max="100" value="${esc(s.max_open_reviews || 10)}" ${admin ? "" : "disabled"}></label>
      <label>سعر يوم الإعلان في شريط الرئيسية (ج.س)<input name="promo_banner_day" type="number" min="0" value="${esc(s.promo_banner_day || 2000)}" ${admin ? "" : "disabled"}></label>
      <label>سعر يوم الإعلان أعلى البحث (ج.س)<input name="promo_search_day" type="number" min="0" value="${esc(s.promo_search_day || 1000)}" ${admin ? "" : "disabled"}></label>
      <label>أقصى إعلانات في الشريط معاً<input name="promo_max_banner" type="number" min="0" max="5" value="${esc(s.promo_max_banner || 2)}" ${admin ? "" : "disabled"}></label>
      <label>مهلة التوثيق (ساعات)<input name="kyc_sla_hours" type="number" value="${esc(s.kyc_sla_hours)}" ${admin ? "" : "disabled"}></label>
      <label>حذف صور الهوية بعد (أيام، 0 = فوراً)<input name="kyc_retention_days" type="number" min="0" max="90" value="${esc(s.kyc_retention_days)}" ${admin ? "" : "disabled"}></label>
      <h3>حساب استلام المدفوعات (يظهر في صفحة الدفع فقط)</h3>
      <label>البنك<input name="b_name" value="${esc(s.bank.name || "")}" ${admin ? "" : "disabled"}></label><label>صاحب الحساب<input name="b_holder" value="${esc(s.bank.holder || "")}" ${admin ? "" : "disabled"}></label>
      <label>رقم الحساب<input name="b_account" dir="ltr" value="${esc(s.bank.account || "")}" ${admin ? "" : "disabled"}></label><label>ملاحظة للمشتري<input name="b_note" value="${esc(s.bank.note || "")}" ${admin ? "" : "disabled"}></label>
      <label>متجر البشرى (رابط المتجر) <small>وحده يستطيع إنشاء صفحات روابط Google Play بلا ملف</small><input name="house_store" dir="ltr" value="${esc(s.house_store || "albushra")}" ${admin ? "" : "disabled"}></label>
      <label>بريد الدعم<input name="support_email" dir="ltr" value="${esc(s.support_email)}" ${admin ? "" : "disabled"}></label><label>بريد الأمان<input name="security_email" dir="ltr" value="${esc(s.security_email)}" ${admin ? "" : "disabled"}></label>
      ${admin ? '<button class="btn primary">حفظ</button>' : '<p class="muted small">التعديل لمدير النظام فقط.</p>'}</form></div>
    <div class="panel"><h2 class="l">🔌 التكاملات</h2><ul class="tl"><li>VirusTotal (فحص متعدد المحركات): <b>${d.integrations.virustotal ? "مفعّل" : "غير مفعّل"}</b></li><li>البريد (Resend): <b>${d.integrations.email ? "مفعّل" : "غير مفعّل"}</b></li><li>Cloudflare Access (جدار إضافي للوحة): <b>${d.integrations.access ? "مفعّل" : "غير مفعّل"}</b></li></ul><p class="small muted">تُضاف كأسرار في GitHub ثم يضعها سير العمل في Cloudflare. الخطوات في docs/OWNER-STEPS-AR.md.</p></div>
  </div>`;
  let deferred = window.__bip;
  if (deferred && $("#inst")) { $("#inst").hidden = false; $("#inst").addEventListener("click", () => deferred.prompt()); }
  $("#pon")?.addEventListener("click", async () => { try { await enablePush({}); await api("/api/push/test", { method: "POST", body: {} }); toast("فُعّلت الإشعارات — وصلك إشعار تجريبي", "ok"); settings().then(wireTop); } catch (er) { fail(er); } });
  $("#ptest")?.addEventListener("click", async () => { try { const r = await api("/api/push/test", { method: "POST", body: {} }); toast(`أُرسل إلى ${ar(r.devices)} جهاز`, "ok"); } catch (er) { fail(er); } });
  $("#poff")?.addEventListener("click", async () => { try { await api("/api/push/unsubscribe", { method: "POST", body: { endpoint: ps.sub.endpoint } }); await ps.sub.unsubscribe(); settings().then(wireTop); } catch (er) { fail(er); } });
  $("#psave")?.addEventListener("click", async () => { try { await api("/api/push/prefs", { method: "POST", body: { endpoint: ps.sub.endpoint, muted: $$("[data-ev]").filter((c) => !c.checked).map((c) => c.dataset.ev), quiet: $("#quiet").checked ? { from: 23, to: 7 } : null } }); toast("حُفظت التفضيلات", "ok"); } catch (er) { fail(er); } });
  $("#emg")?.addEventListener("click", async () => {
    const off = !BADGES.downloadsOff;
    const r = await dialog({ title: off ? "إيقاف كل التنزيلات؟" : "إعادة التشغيل؟", okClass: off ? "danger" : "ok", ok: off ? "إيقاف الآن" : "إعادة التشغيل", fields: [{ name: "reason", label: "السبب", type: "textarea", required: true, min: 10 }] });
    if (!r) return;
    try { await api("/api/admin/emergency", { method: "POST", body: { downloadsOff: off, reason: r.reason } }); await refreshBadges(); settings().then(wireTop); } catch (er) { fail(er); }
  });
  $("#bl")?.addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/admin/blocklist", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); toast("أُضيف للحظر", "ok"); e.target.reset(); } catch (er) { fail(er); } });
  $("#sf")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const body = { ...f, bank: { name: f.b_name, holder: f.b_holder, account: f.b_account, note: f.b_note } };
    for (const k of ["b_name", "b_holder", "b_account", "b_note"]) delete body[k];
    try { const r = await api("/api/admin/settings", { method: "PUT", body }); toast(r.changes.commission_next !== undefined ? "حُفظ. تغيير العمولة مجدول بعد 30 يوماً" : "حُفظت الإعدادات", "ok"); settings().then(wireTop); } catch (er) { fail(er); }
  });
}
// ------------------------------------------------------------ editorial collections
async function collections() {
  const d = await api("/api/admin/collections");
  $("#main").innerHTML = top("المجموعات المختارة", '<button class="btn primary sm" id="newc">+ مجموعة</button>') + `<p class="muted small">قوائم يختارها فريق المحتوى وتظهر في الرئيسية بصفحة خاصة، مثل «أفضل تطبيقات رمضان» أو «كتب للأطفال».</p>
    ${d.collections.length ? `<div class="tw"><table class="t"><thead><tr><th>المجموعة</th><th>الأعمال</th><th>الحالة</th><th></th></tr></thead><tbody>${d.collections.map((x) => `<tr><td><b>${esc(x.title)}</b><br><small class="muted" dir="ltr">/collection/${esc(x.slug)}</small></td><td>${ar(x.items.length)}</td><td><span class="pill ${x.status === "published" ? "ok" : "mute"}">${x.status === "published" ? "منشورة" : "مسودة"}</span>${x.on_home ? ' <span class="pill info">الرئيسية</span>' : ""}</td>
      <td style="white-space:nowrap"><button class="btn sm" data-ce="${esc(x.id)}">تعديل</button> <button class="btn sm danger" data-cd="${esc(x.id)}">حذف</button></td></tr>`).join("")}</tbody></table></div>` : '<div class="empty"><p>لا مجموعات بعد.</p></div>'}`;
  const edit = async (x) => {
    const chosen = new Set((x?.items || []).map((i) => i.item_id));
    const v = await dialog({ title: x ? "تعديل مجموعة" : "مجموعة جديدة", wide: true, fields: [
      { name: "title", label: "عنوان المجموعة", required: true, min: 3, value: x?.title }, { name: "subtitle", label: "سطر وصفي", value: x?.subtitle },
      { name: "slug", label: "الرابط (إنجليزي)", required: true, dir: "ltr", value: x?.slug, placeholder: "ramadan-apps" },
      { name: "sort", label: "الترتيب", type: "number", value: x?.sort ?? 0 },
      { name: "status", label: "الحالة", type: "select", options: [["draft", "مسودة"], ["published", "منشورة"]], value: x?.status || "draft" },
      { name: "onHome", label: "تظهر في الرئيسية", type: "checkbox", value: x ? !!x.on_home : true }],
      html: `<fieldset class="picks" style="max-height:40vh;overflow:auto"><legend>الأعمال (بالترتيب)</legend>${d.published.map((i) => `<label class="check"><input type="checkbox" name="it_${esc(i.id)}"${chosen.has(i.id) ? " checked" : ""}><span>${esc(i.title)} <small class="muted">${TYPE_AR[i.type]}</small></span></label>`).join("")}</fieldset>`, ok: "حفظ" });
    if (!v) return;
    const prev = (x?.items || []).map((i) => i.item_id);
    const picked = Object.keys(v).filter((k) => k.startsWith("it_") && v[k]).map((k) => k.slice(3));
    const items = [...prev.filter((i) => picked.includes(i)), ...picked.filter((i) => !prev.includes(i))];
    try { await api("/api/admin/collections", { method: "POST", body: { id: x?.id, title: v.title, subtitle: v.subtitle, slug: v.slug, sort: Number(v.sort || 0), status: v.status, onHome: v.onHome, items } }); toast("حُفظت المجموعة", "ok"); collections().then(wireTop); } catch (er) { fail(er); }
  };
  $("#newc")?.addEventListener("click", () => edit(null));
  $$("[data-ce]").forEach((b) => b.addEventListener("click", () => edit(d.collections.find((x) => x.id === b.dataset.ce))));
  $$("[data-cd]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await dialog({ title: "حذف المجموعة؟", ok: "حذف", okClass: "danger" }))) return;
    try { await api(`/api/admin/collections/${b.dataset.cd}/delete`, { method: "POST", body: {} }); collections().then(wireTop); } catch (er) { fail(er); }
  }));
}

// ------------------------------------------------------------ pre-registration pages
async function prereg() {
  const d = await api("/api/admin/prereg");
  const S = { requested: ["warn", "بانتظار القرار"], approved: ["ok", "معتمدة"], rejected: ["bad", "مرفوضة"] };
  $("#main").innerHTML = top("التسجيل المسبق") + `<p class="muted small">صفحة «قريباً» تعرض الاسم والوصف واللقطات قبل النشر، بلا ملف قابل للتنزيل. راجع النص والصور كأي محتوى عام.</p>
    ${d.items.length ? `<div class="cards">${d.items.map((x) => `<div class="panel"><div style="display:flex;gap:10px;align-items:center">${x.icon ? `<img src="${esc(x.icon)}" width="52" height="52" style="border-radius:12px" alt="">` : ""}<div><b>${esc(x.title || "—")}</b><br><small class="muted">${esc(x.store_name)} • ${TYPE_AR[x.type]}</small></div><span class="pill ${S[x.prereg_status][0]}" style="margin-inline-start:auto">${S[x.prereg_status][1]}${x.prereg_status === "approved" ? ` • ${ar(x.prereg_count)}` : ""}</span></div>
      ${x.summary ? `<p><b>${esc(x.summary)}</b></p>` : ""}<p class="small">${esc((x.description || "").slice(0, 600))}</p>
      ${x.shots.length ? `<div class="shots" style="display:flex;gap:6px;overflow:auto">${x.shots.map((s) => `<img src="${esc(s)}" style="height:120px;border-radius:8px" alt="">`).join("")}</div>` : ""}
      ${x.prereg_status === "requested" ? `<p style="display:flex;gap:8px"><button class="btn ok sm" data-pr="${esc(x.id)}" data-d="approve">اعتماد</button><button class="btn danger sm" data-pr="${esc(x.id)}" data-d="reject">رفض</button></p>` : ""}</div>`).join("")}</div>` : '<div class="empty"><p>لا طلبات حالياً.</p></div>'}`;
  $$("[data-pr]").forEach((b) => b.addEventListener("click", async () => {
    const appr = b.dataset.d === "approve";
    const r = await dialog({ title: appr ? "اعتماد صفحة «قريباً»" : "رفض الطلب", ok: appr ? "اعتماد ونشر الصفحة" : "رفض", okClass: appr ? "ok" : "danger", html: appr ? '<p class="small">ستُبلَّغ متابعات المتجر فوراً.</p>' : "", fields: appr ? [] : [{ name: "reason", label: "السبب (يصل للناشر)", type: "textarea", required: true, min: 5 }] });
    if (!r) return;
    try { await api(`/api/admin/prereg/${b.dataset.pr}/decide`, { method: "POST", body: { decision: b.dataset.d, reason: r.reason } }); toast("تم", "ok"); prereg().then(wireTop); } catch (er) { fail(er); }
  }));
}

// ------------------------------------------------------------ sponsored placements
async function promotions() {
  const d = await api("/api/admin/promotions");
  const S = { requested: ["warn", "بانتظار الدفع"], approved: ["ok", "معتمد"], rejected: ["bad", "مرفوض"], ended: ["mute", "منتهٍ"] };
  const nowMs = Date.now();
  $("#main").innerHTML = top("الإعلانات المموّلة") + `<p class="muted small">طابق رقم التحويل مع كشف بنكك قبل الاعتماد. الإعلان يظهر بعلامة «إعلان» ولا يتجاوز الفحص. الأسعار الحالية: الشريط ${sdg(d.prices.banner)}/يوم • البحث ${sdg(d.prices.search)}/يوم (تُعدّل من الإعدادات).</p>
    ${d.items.length ? `<div class="tw"><table class="t"><thead><tr><th>العمل</th><th>المكان والمدة</th><th>المبلغ والتحويل</th><th>الأداء</th><th>الحالة</th><th></th></tr></thead><tbody>${d.items.map((x) => `<tr><td><b>${esc(x.title)}</b><br><small class="muted">${esc(x.store_name)}</small></td>
      <td>${x.slot === "banner" ? "شريط الرئيسية" : "أعلى البحث"} • ${ar(x.days)} يوماً${x.starts_at ? `<br><small class="muted">${date(x.starts_at)} ← ${date(x.ends_at)}</small>` : ""}</td>
      <td>${sdg(x.price)}<br><small class="muted" dir="ltr">${esc(x.payment_ref || "—")}</small></td>
      <td><small>${ar(x.impressions)} ظهور • ${ar(x.clicks)} نقرة</small></td>
      <td><span class="pill ${S[x.status][0]}">${x.status === "approved" && x.ends_at < nowMs ? "انتهت مدته" : S[x.status][1]}</span></td>
      <td style="white-space:nowrap">${x.status === "requested" ? `<button class="btn ok sm" data-pm="${esc(x.id)}" data-d="approve">اعتماد</button> <button class="btn danger sm" data-pm="${esc(x.id)}" data-d="reject">رفض</button>` : x.status === "approved" && x.ends_at > nowMs ? `<button class="btn sm danger" data-pm="${esc(x.id)}" data-d="end">إنهاء</button>` : ""}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty"><p>لا طلبات حالياً.</p></div>'}`;
  $$("[data-pm]").forEach((b) => b.addEventListener("click", async () => {
    const dd = b.dataset.d;
    const r = await dialog({ title: { approve: "اعتماد الإعلان", reject: "رفض الطلب", end: "إنهاء الإعلان مبكراً" }[dd], ok: "تنفيذ", okClass: dd === "approve" ? "ok" : "danger",
      fields: dd === "approve" ? [{ name: "start", label: "تاريخ البدء", type: "date", value: new Date().toISOString().slice(0, 10) }, { name: "paymentRef", label: "رقم التحويل المطابق", dir: "ltr" }] : [{ name: "reason", label: "السبب (يصل للناشر)", type: "textarea", required: true, min: 5 }] });
    if (!r) return;
    try { await api(`/api/admin/promotions/${b.dataset.pm}/decide`, { method: "POST", body: { decision: dd, ...r } }); toast("تم", "ok"); promotions().then(wireTop); } catch (er) { fail(er); }
  }));
}

const EVT = { "submission.new": "عمل جديد للمراجعة", "submission.red": "عمل مصنّف خطر / رفض آلي خطير", "submission.sla": "تجاوز مهلة المراجعة", "kyc.new": "طلب توثيق جديد", "kyc.sla": "تأخر طلب توثيق", "payment.new": "تحويل بانتظار المطابقة", "payment.mismatch": "رقم عملية مكرر / مبلغ مختلف", "refund.new": "طلب استرداد", "payout.new": "طلب سحب", "payout.second": "سحب يحتاج موافقتك الثانية", "report.new": "بلاغ جديد", "report.security": "بلاغ أمني عاجل", "rescan.alert": "خطر في عمل منشور / طوارئ", "ticket.new": "تذكرة دعم", system: "تغييرات النظام والفريق" };

window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.__bip = e; });
document.addEventListener("visibilitychange", () => { if (!document.hidden && ME) refreshBadges(); });
boot();
