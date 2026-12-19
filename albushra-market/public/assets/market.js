// Storefront interactions + the account area (/account, /login, /checkout...).
import { $, $$, esc, ar, money, sdg, date, ago, api, toast, dialog, uploadSmall, shrinkImage, enablePush, pushState, ApiError } from "/assets/lib.js";

let me = null;
const meReady = api("/api/auth/me").then((d) => (me = d)).catch(() => (me = { user: null }));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

meReady.then(() => {
  const a = $("[data-acct]");
  if (a && me.user) a.querySelector("span").textContent = me.user.name.split(" ")[0] + (me.unread ? ` (${ar(me.unread)})` : "");
});

const go = (p) => { location.href = p; };

// ------------------------------------------------------------ Android store app (native installer)
const NATIVE = window.AlBushraNative || null;
const natJson = (fn, ...a) => { try { return JSON.parse(NATIVE[fn](...a)); } catch { return null; } };
const natListeners = new Set();
window.__bmNative = (s) => {
  let e;
  try { e = typeof s === "string" ? JSON.parse(s) : s; } catch { return; }
  natListeners.forEach((f) => f(e));
  if (e.type === "toast") toast(e.message);
};
if (NATIVE) document.documentElement.classList.add("native");
async function nativeInstall({ itemId, pkg, sha, cert, title, vc }) {
  if (!NATIVE.canInstall()) {
    const ok = await dialog({ title: "السماح بالتثبيت", html: "<p>لتثبيت التطبيقات مباشرة يحتاج سوق بشرى إذناً لمرة واحدة من أندرويد: «السماح من هذا المصدر».</p><p class='muted small'>نفحص كل ملف ونطابق بصمته وتوقيع ناشره على جهازك قبل تسليمه لأندرويد.</p>", ok: "فتح الإعدادات" });
    if (ok) NATIVE.openInstallSettings();
    return false;
  }
  const d = await api(`/api/items/${itemId}/download`, { method: "POST" });
  NATIVE.install(JSON.stringify({ url: location.origin + d.url, sha256: sha, cert, package: pkg, title, versionCode: vc }));
  return true;
}
const NSTEP = { verifying: "يتحقق من البصمة والتوقيع…", installing: "جارٍ التثبيت…" };
const needLogin = () => go(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
function fail(e) {
  if (e instanceof ApiError && e.data && e.data.login) return needLogin();
  if (e instanceof ApiError && e.data && e.data.verifyEmail) return go(`/verify?next=${encodeURIComponent(location.pathname)}`);
  toast(e.message, "err");
}

// ------------------------------------------------------------ item page
const item = $("[data-item]") || $("[data-bundle]");
if (item) {
  const id = item.dataset.item, bundleId = item.dataset.bundle, price = Number(item.dataset.price);
  const target = bundleId ? { bundleId } : { itemId: id };
  $("[data-get]", item)?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      await meReady;
      if (price > 0) {
        if (!me.user) return needLogin();
        let owned = false;
        if (!bundleId) try { owned = (await api(`/api/items/${encodeURIComponent(location.pathname.split("/").pop())}`)).owned; } catch {}
        if (!owned) {
          const pending = dialog({ title: "تأكيد الشراء", html: `<p>ستشتري <b>${esc(item.dataset.title)}</b> بمبلغ <b data-final>${money(price)}</b> شاملاً كل الرسوم.</p>
            <div class="coupon"><label>كود خصم (اختياري)<input name="coupon" maxlength="24" autocomplete="off" dir="ltr" style="text-transform:uppercase"></label><button type="button" class="btn sm" data-apply>تطبيق الكود</button></div><p class="small" data-cmsg></p>
            <p class="muted small">الدفع بتحويل بنكك إلى حساب المنصة الظاهر في الصفحة التالية فقط. بعد تأكيد التحويل يظهر العمل في مكتبتك.</p><p class="note small">⚠️ لا تحوّل لأي رقم يصلك خارج صفحة الدفع الرسمية.</p>`, ok: "متابعة للدفع" });
          const dlg = $$("dialog").pop();
          $("[data-apply]", dlg)?.addEventListener("click", async () => {
            const code = $("[name=coupon]", dlg).value.trim(), msg = $("[data-cmsg]", dlg);
            if (!code) return;
            try {
              const r = await api("/api/coupons/check", { method: "POST", body: { ...target, code } });
              $("[data-final]", dlg).innerHTML = r.price ? `${money(r.price)} <s class="muted">${money(r.list)}</s>` : `مجاناً <s class="muted">${money(r.list)}</s>`;
              msg.className = "small ok"; msg.textContent = `✓ ${r.label}`;
            } catch (er) { msg.className = "small err"; msg.textContent = er.message; }
          });
          const ok = await pending;
          if (!ok) return;
          const o = await api("/api/orders", { method: "POST", body: { ...target, coupon: (ok.coupon || "").trim() || undefined } });
          if (o.paid) { toast("تم! أصبح في مكتبتك", "ok"); return go("/account/library"); }
          return go(`/checkout/${o.number}`);
        }
        if (bundleId) return;
      }
      if (NATIVE && item.dataset.pkg) {
        if (await nativeInstall({ itemId: id, pkg: item.dataset.pkg, sha: item.dataset.sha, cert: item.dataset.cert, title: item.dataset.title, vc: Number(item.dataset.vc) })) btn.textContent = "جارٍ التنزيل…";
        return;
      }
      const d = await api(`/api/items/${id}/download`, { method: "POST" });
      toast("بدأ التنزيل… طابق بصمة الملف في بطاقة الثقة إن أردت", "ok");
      location.href = d.url;
    } catch (e) { fail(e); } finally { btn.disabled = false; }
  });

  // In the Android app: install / update / open, with live progress from the native installer.
  if (NATIVE && item.dataset.pkg) {
    const pkg = item.dataset.pkg, vc = Number(item.dataset.vc), btn = $("[data-get]", item), label0 = btn.textContent;
    let mode = "get";
    const note = document.createElement("p");
    note.className = "fine nstate";
    btn.closest(".iact2").after(note);
    const paint = () => {
      if (NATIVE.busy(pkg)) return;
      const info = natJson("appInfo", pkg) || {};
      btn.disabled = false;
      note.innerHTML = "";
      if (!info.installed) { mode = "get"; btn.textContent = label0 === "تنزيل" ? "تثبيت" : label0; return; }
      if (info.cert && item.dataset.cert && info.cert.toUpperCase() !== item.dataset.cert.toUpperCase()) {
        mode = "foreign"; btn.textContent = "مثبّت من مصدر آخر";
        note.innerHTML = '⚠️ النسخة على جهازك موقّعة بمفتاح غير مفتاح الناشر المعتمد هنا. <button class="link" data-un>إزالتها</button> ثم التثبيت من السوق.';
      } else if (Number(info.versionCode) < vc) {
        mode = "update"; btn.textContent = `تحديث إلى ${item.dataset.vname || ""}`.trim();
        note.textContent = `المثبّت: ${info.versionName || info.versionCode}`;
      } else {
        mode = "open"; btn.textContent = "فتح";
        note.innerHTML = `مثبّت على جهازك${info.versionName ? ` • ${esc(info.versionName)}` : ""} • <button class="link" data-un>إزالة</button>`;
      }
      $("[data-un]", note)?.addEventListener("click", () => NATIVE.uninstall(pkg));
    };
    btn.addEventListener("click", (e) => {
      if (mode === "open") { e.stopImmediatePropagation(); NATIVE.open(pkg); }
      else if (mode === "foreign") { e.stopImmediatePropagation(); NATIVE.uninstall(pkg); }
    }, true);
    natListeners.add((e) => {
      if (e.type === "resume") return paint();
      if (e.package !== pkg) return;
      if (e.type === "progress") { btn.disabled = true; btn.textContent = `جارٍ التنزيل ${ar(e.pct)}٪`; }
      else if (NSTEP[e.type]) { btn.disabled = true; btn.textContent = NSTEP[e.type]; }
      else if (e.type === "installed") { toast("تم التثبيت ✓ ملف مفحوص وموقّع من الناشر المعتمد", "ok"); paint(); }
      else if (e.type === "error") { toast(e.message, "err"); paint(); }
      else if (e.type === "done" || e.type === "cancelled") paint();
    });
    paint();
  }

  // Wishlist, follow, pre-registration, helpful votes.
  const storeId = item.dataset.store;
  const press = (el, on) => { if (!el) return; el.setAttribute("aria-pressed", on ? "true" : "false"); el.classList.toggle("on", !!on); };
  const followTxt = (el, on) => { if (el && !el.classList.contains("big")) el.textContent = on ? "تتابعه ✓" : "متابعة"; };
  if (id) api(`/api/me/state?item=${encodeURIComponent(id)}${storeId ? `&store=${encodeURIComponent(storeId)}` : ""}`).then((s) => {
    if (!s.user) return;
    press($("[data-wish]", item), s.wish);
    press($("[data-prereg]", item), s.prereg); if (s.prereg) $("[data-prereg]", item).lastChild.textContent = " مسجّل — سنبلغك";
    $$("[data-follow]", item).forEach((b) => { press(b, s.follow); followTxt(b, s.follow); });
    for (const rid of s.votes || []) press($(`[data-helpful="${rid}"]`, item), true);
  }).catch(() => {});
  $("[data-wish]", item)?.addEventListener("click", async (e) => {
    const b = e.currentTarget, on = b.getAttribute("aria-pressed") !== "true";
    try { await api(`/api/wishlist/${id}`, { method: "POST", body: { on } }); press(b, on); toast(on ? "أُضيف إلى قائمة أمنياتك — نبلغك إن نزل السعر" : "أُزيل من قائمة الأمنيات", "ok"); } catch (er) { fail(er); }
  });
  $("[data-prereg]", item)?.addEventListener("click", async (e) => {
    const b = e.currentTarget, on = b.getAttribute("aria-pressed") !== "true";
    try { await api(`/api/prereg/${id}`, { method: "POST", body: { on } }); press(b, on); b.lastChild.textContent = on ? " مسجّل — سنبلغك" : " سجّل مسبقاً"; toast(on ? "سجّلناك! يصلك إشعار يوم النشر" : "أُلغي التسجيل المسبق", "ok"); if (on) enablePush().catch(() => {}); } catch (er) { fail(er); }
  });
  $$("[data-helpful]", item).forEach((b) => b.addEventListener("click", async () => {
    try { const r = await api(`/api/reviews/${b.dataset.helpful}/helpful`, { method: "POST", body: {} }); press(b, r.on); $("b", b).textContent = r.helpful ? ar(r.helpful) : ""; } catch (er) { fail(er); }
  }));

  const rf = $("[data-review-form]");
  meReady.then(() => {
    if (!rf || !me.user) return;
    rf.innerHTML = `<form class="form" style="max-width:none"><div class="rate" role="radiogroup" aria-label="تقييمك">${[1, 2, 3, 4, 5].map((n) => `<label class="check" style="display:inline-flex"><input type="radio" name="rating" value="${n}" required> ${"★".repeat(n)}</label>`).join(" ")}</div>
      <label>تعليقك (اختياري)<textarea name="body" maxlength="1500" rows="3"></textarea></label><button class="btn sm">نشر التقييم</button></form>`;
    $("form", rf).addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      try { await api(`/api/items/${id}/reviews`, { method: "POST", body: { rating: Number(f.rating), body: f.body } }); toast("شكراً! نُشر تقييمك", "ok"); setTimeout(() => location.reload(), 800); } catch (er) { fail(er); }
    });
  });
  $$(".hash[data-copy]").forEach((el) => el.addEventListener("click", () => navigator.clipboard?.writeText(el.textContent.trim()).then(() => toast("نُسخت البصمة"))));
}

{
  const fb = $$("[data-follow]");
  const sh = $(".store-h[data-store]");
  if (sh) api(`/api/me/state?store=${encodeURIComponent(sh.dataset.store)}`).then((s) => { if (s.follow) fb.forEach((b) => { b.setAttribute("aria-pressed", "true"); b.classList.add("on"); }); }).catch(() => {});
  fb.forEach((b) => b.addEventListener("click", async () => {
    const on = b.getAttribute("aria-pressed") !== "true";
    try {
      await api(`/api/follow/${b.dataset.follow}`, { method: "POST", body: { on } });
      fb.forEach((x) => { x.setAttribute("aria-pressed", on ? "true" : "false"); x.classList.toggle("on", on); if (!x.classList.contains("big")) x.textContent = on ? "تتابعه ✓" : "متابعة"; });
      toast(on ? "تتابع المتجر الآن — يصلك إشعار بكل جديد" : "ألغيت المتابعة", "ok");
      if (on) enablePush().catch(() => {});
    } catch (er) { fail(er); }
  }));
}

// ------------------------------------------------------------ search suggestions
{
  const inp = $("header.top input[name=q]");
  if (inp) {
    const box = document.createElement("div");
    box.className = "suggest"; box.hidden = true; box.setAttribute("role", "listbox");
    inp.closest("form").append(box);
    let tmr, last = "";
    inp.addEventListener("input", () => {
      clearTimeout(tmr);
      tmr = setTimeout(async () => {
        const q = inp.value.trim();
        if (q === last) return; last = q;
        if (q.length < 2) { box.hidden = true; return; }
        try {
          const d = await api(`/api/suggest?q=${encodeURIComponent(q)}`);
          if (inp.value.trim() !== q) return;
          box.innerHTML = d.items.length ? d.items.map((x) => `<a role="option" href="${esc(x.url)}">${x.icon ? `<img src="${esc(x.icon)}" alt="">` : "<i></i>"}<span><b>${esc(x.title)}</b><small>${esc(x.store)}</small></span></a>`).join("") + `<a class="all" href="/search?q=${encodeURIComponent(q)}">كل النتائج لـ«${esc(q)}»</a>` : `<a class="all" href="/search?q=${encodeURIComponent(q)}">ابحث عن «${esc(q)}»</a>`;
          box.hidden = false;
        } catch {}
      }, 180);
    });
    inp.addEventListener("blur", () => setTimeout(() => (box.hidden = true), 200));
    inp.addEventListener("focus", () => { if (box.innerHTML && inp.value.trim().length > 1) box.hidden = false; });
  }
}

$$("[data-report]").forEach((b) => b.addEventListener("click", async () => {
  const type = b.dataset.report;
  const reasons = type === "copyright" ? [["حقوق ملكية", "هذا عملي أو أملك حقوقه"]] : [["برمجية ضارة أو مريبة", "برمجية ضارة أو مريبة"], ["احتيال", "احتيال أو خداع"], ["لا يطابق الوصف", "لا يطابق الوصف"], ["محتوى ممنوع", "محتوى ممنوع أو مسيء"], ["انتحال", "ينتحل علامة أو ناشراً آخر"], ["أخرى", "سبب آخر"]];
  const v = await dialog({ title: type === "copyright" ? "الإبلاغ عن انتهاك حقوق" : "إبلاغ", fields: [
    { name: "reason", label: "السبب", type: "select", options: reasons, required: true },
    { name: "details", label: type === "copyright" ? "اشرح حقك وأرفق رابط النشر الأصلي" : "التفاصيل", type: "textarea", required: type === "copyright", min: type === "copyright" ? 30 : 0 },
    { name: "contact", label: "وسيلة تواصل (اختياري إن كنت مسجّلاً)", type: "text" }], ok: "إرسال البلاغ" });
  if (!v) return;
  try { await api("/api/reports", { method: "POST", body: { targetType: v.reason === "برمجية ضارة أو مريبة" ? "security" : type, targetId: b.dataset.target, reason: v.reason, details: v.details, contact: v.contact } }); toast("وصل بلاغك لفريق المراجعة. شكراً لك", "ok"); } catch (e) { fail(e); }
}));

$("[data-ticket]")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("/api/tickets", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); e.target.reset(); toast("وصلت رسالتك، سنرد على بريدك", "ok"); } catch (er) { fail(er); }
});

// ------------------------------------------------------------ account area
const app = $("#app");
if (app) route();

async function route() {
  await meReady;
  const p = location.pathname, q = new URLSearchParams(location.search);
  const next = q.get("next") && q.get("next").startsWith("/") && !q.get("next").startsWith("//") ? q.get("next") : "/account";
  try {
    if (p === "/login") return me.user ? go(next) : loginView(next);
    if (p === "/register") return me.user ? go(next) : registerView(next);
    if (p === "/forgot") return forgotView();
    if (!me.user) return needLogin();
    if (p === "/verify") return verifyView(next);
    if (p.startsWith("/checkout/")) return checkoutView(decodeURIComponent(p.split("/")[2]));
    if (p.startsWith("/account/orders/")) return checkoutView(decodeURIComponent(p.split("/")[3]));
    const views = { "/account": overview, "/account/library": library, "/account/orders": orders, "/account/settings": settingsView, "/account/support": support, "/account/notifications": notifications, "/account/wishlist": wishlist, "/account/following": following, "/account/apps": myApps };
    return (views[p] || overview)();
  } catch (e) { app.innerHTML = `<div class="empty"><p>${esc(e.message)}</p></div>`; }
}

function nav(cur) {
  const items = [["/account", "حسابي"], ...(NATIVE ? [["/account/apps", "تطبيقاتي"]] : []), ["/account/library", "مكتبتي"], ["/account/wishlist", "الأمنيات"], ["/account/following", "أتابعهم"], ["/account/orders", "طلباتي"], ["/account/notifications", `الإشعارات${me.unread ? ` (${ar(me.unread)})` : ""}`], ["/account/support", "الدعم"], ["/account/settings", "الأمان والإعدادات"]];
  return `<nav class="acc-nav">${items.map(([h, t]) => `<a href="${h}"${h === cur ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>`;
}

function loginView(next) {
  app.innerHTML = `<div class="auth"><h1>تسجيل الدخول</h1><form class="form" id="f">
    <label>البريد الإلكتروني<input name="email" type="email" required autocomplete="email" dir="ltr"></label>
    <label>كلمة المرور<input name="password" type="password" required autocomplete="current-password"></label>
    <label id="totp" hidden>رمز التحقق بخطوتين<input name="code" inputmode="numeric" pattern="\\d{6}" maxlength="6" autocomplete="one-time-code" dir="ltr"></label>
    <button class="btn primary big">دخول</button>
    <p class="muted small"><a href="/forgot">نسيت كلمة المرور؟</a> · ليس لديك حساب؟ <a href="/register?next=${encodeURIComponent(next)}">أنشئ حساباً</a></p></form></div>`;
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    try { await api("/api/auth/login", { method: "POST", body: b }); go(next); }
    catch (er) { if (er.data && er.data.need2fa) { $("#totp").hidden = false; $("#totp input").focus(); toast("أدخل الرمز من تطبيق المصادقة"); } else fail(er); }
  });
}
function registerView(next) {
  app.innerHTML = `<div class="auth"><h1>حساب جديد</h1><form class="form" id="f">
    <label>الاسم<input name="name" required minlength="2" maxlength="80" autocomplete="name"></label>
    <label>البريد الإلكتروني<input name="email" type="email" required autocomplete="email" dir="ltr"></label>
    <label>كلمة المرور <small>10 أحرف على الأقل، اخلط حروفاً وأرقاماً</small><input name="password" type="password" required minlength="10" autocomplete="new-password"></label>
    <label>تأكيد كلمة المرور<input name="password2" type="password" required minlength="10" autocomplete="new-password"></label>
    <label class="check"><input type="checkbox" name="terms" required><span>أوافق على <a href="/policies/terms" target="_blank">شروط الاستخدام</a> و<a href="/policies/privacy" target="_blank">سياسة الخصوصية</a></span></label>
    <button class="btn primary big">إنشاء الحساب</button><p class="muted small">لديك حساب؟ <a href="/login">سجّل الدخول</a></p></form></div>`;
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = Object.fromEntries(new FormData(e.target));
    b.terms = !!e.target.terms.checked;
    try { await api("/api/auth/register", { method: "POST", body: b }); go(`/verify?next=${encodeURIComponent(next)}`); } catch (er) { fail(er); }
  });
}
function forgotView() {
  app.innerHTML = `<div class="auth"><h1>استعادة كلمة المرور</h1><form class="form" id="f1">
    <label>بريدك<input name="email" type="email" required dir="ltr"></label><button class="btn primary">أرسل الرمز</button></form>
    <form class="form" id="f2" hidden><p class="muted">إن كان البريد مسجّلاً فستصلك رسالة برمز من 6 أرقام.</p>
    <label>الرمز<input name="code" inputmode="numeric" maxlength="6" required dir="ltr"></label>
    <label>كلمة مرور جديدة<input name="password" type="password" minlength="10" required autocomplete="new-password"></label><button class="btn primary">تعيين</button></form></div>`;
  let email = "";
  $("#f1").addEventListener("submit", async (e) => { e.preventDefault(); email = e.target.email.value; try { await api("/api/auth/forgot", { method: "POST", body: { email } }); e.target.hidden = true; $("#f2").hidden = false; } catch (er) { fail(er); } });
  $("#f2").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/auth/reset", { method: "POST", body: { email, ...Object.fromEntries(new FormData(e.target)) } }); toast("تم. سجّل الدخول بكلمة المرور الجديدة", "ok"); setTimeout(() => go("/login"), 900); } catch (er) { fail(er); } });
}
function verifyView(next) {
  if (me.user.email_verified) return go(next);
  app.innerHTML = `<div class="auth"><h1>أكّد بريدك</h1><p class="muted">أرسلنا رمزاً من 6 أرقام إلى <b dir="ltr">${esc(me.user.email)}</b>.</p>
    <form class="form" id="f"><label>الرمز<input name="code" inputmode="numeric" maxlength="6" required autocomplete="one-time-code" dir="ltr"></label><button class="btn primary big">تأكيد</button>
    <button type="button" class="link" id="again">أعد إرسال الرمز</button></form></div>`;
  $("#f").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/auth/verify", { method: "POST", body: { code: e.target.code.value } }); toast("تم تأكيد بريدك", "ok"); go(next); } catch (er) { fail(er); } });
  $("#again").addEventListener("click", async () => { try { await api("/api/auth/verify/send", { method: "POST", body: {} }); toast("أُرسل رمز جديد"); } catch (er) { fail(er); } });
}

async function overview() {
  const u = me.user;
  app.innerHTML = `${nav("/account")}<section class="box"><h1>أهلاً ${esc(u.name)}</h1><p class="muted" dir="ltr" style="text-align:right">${esc(u.email)}</p>
    <div class="grid3">
      <a class="help-card" href="/account/library"><b>مكتبتي</b><span>مشترياتك وتنزيلاتك وتحديثاتها</span></a>
      <a class="help-card" href="/account/orders"><b>طلباتي</b><span>حالة الدفع والاسترداد</span></a>
      <a class="help-card" href="/publisher"><b>${me.publisher ? `متجرك: ${esc(me.publisher.store_name)}` : "انشر عملك"}</b><span>${me.publisher ? "لوحة الناشر" : "حوّل حسابك لمتجر ناشر موثّق"}</span></a>
    </div>
    ${!u.email_verified ? '<p class="note">بريدك غير مؤكد. <a href="/verify">أكّده الآن</a> لتتمكن من الشراء.</p>' : ""}
    ${!u.totp_enabled ? '<p class="note">ننصحك بتفعيل <a href="/account/settings">التحقق بخطوتين</a> لحماية حسابك.</p>' : ""}
    ${me.staff ? `<p><a class="btn" href="https://${location.hostname.split(".").length > 2 ? location.hostname.replace(/^[^.]+\./, "admin.") : "admin." + location.hostname}/">لوحة الإدارة ←</a></p>` : ""}
    <button class="btn ghost sm" id="out">تسجيل الخروج</button></section>`;
  $("#out").addEventListener("click", async () => { await api("/api/auth/logout", { method: "POST", body: {} }); go("/"); });
}

const li = (i, extra = "") => `<a class="li" href="${esc(i.url)}">${i.icon ? `<img src="${esc(i.icon)}" alt="">` : '<span class="phs"></span>'}<span><b>${esc(i.title)}</b><small>${esc(i.store.name)} • ${esc(i.version || "")}</small></span><span>${extra}</span></a>`;
async function library() {
  app.innerHTML = nav("/account/library") + '<div class="spin"></div>';
  const d = await api("/api/me/library");
  app.innerHTML = `${nav("/account/library")}<h2>مشترياتي</h2>${d.owned.length ? `<div class="list">${d.owned.map((i) => li(i, '<span class="pill ok">مملوك</span>')).join("")}</div>` : '<p class="muted">لم تشترِ شيئاً بعد.</p>'}
    <h2 style="margin-top:24px">تنزيلاتي المجانية</h2>${d.downloaded.length ? `<div class="list">${d.downloaded.map((i) => li(i)).join("")}</div>` : '<p class="muted">لا تنزيلات بعد.</p>'}`;
}

async function myApps() {
  app.innerHTML = nav("/account/apps") + '<div class="spin"></div>';
  if (!NATIVE) {
    app.innerHTML = `${nav("/account/apps")}<div class="empty"><p>إدارة التطبيقات المثبتة والتحديثات التلقائية متاحة في تطبيق سوق بشرى لأندرويد.</p><a class="btn" href="/android">حمّل التطبيق</a></div>`;
    return;
  }
  const pk = await api("/api/v1/packages");
  const mine = natJson("installedOf", JSON.stringify(pk.packages)) || [];
  const d = mine.length ? await api("/api/v1/updates", { method: "POST", body: { apps: mine } }) : { updates: [], apps: [], mismatched: [] };
  const ups = new Map(d.updates.map((u) => [u.package, u]));
  const auto = NATIVE.getAutoUpdate(), wifi = NATIVE.getWifiOnly(), notif = NATIVE.notificationsAllowed();
  const row = (a) => {
    const u = ups.get(a.package), inst = mine.find((x) => x.package === a.package), bad = d.mismatched.includes(a.package);
    return `<div class="li napp" data-pkg="${esc(a.package)}">${a.icon ? `<img src="${esc(a.icon)}" alt="">` : '<span class="phs"></span>'}<span><b><a href="${esc(a.url)}">${esc(a.title)}</a></b>
      <small>${bad ? '<span class="err">⚠️ موقّع بمفتاح آخر — أزله وثبّت من السوق</span>' : u ? `${esc(u.versionName || "")} متاح • ${esc(u.notes ? u.notes.slice(0, 80) : "إصدار مفحوص")}` : `محدّث • ${esc(a.versionName || "")}`}</small></span>
      <span>${bad ? `<button class="btn sm ghost" data-un="${esc(a.package)}">إزالة</button>` : u ? `<button class="btn sm primary" data-up="${esc(a.package)}">تحديث</button>` : `<button class="btn sm ghost" data-open="${esc(a.package)}">فتح</button>`}</span></div>`;
  };
  app.innerHTML = `${nav("/account/apps")}<h2>تطبيقاتي</h2>
    <section class="box nset"><label class="check"><input type="checkbox" id="au"${auto ? " checked" : ""}><span><b>تحديث تلقائي</b><small>للتطبيقات المجانية التي ثبّتها السوق، بعد مطابقة البصمة والتوقيع</small></span></label>
      <label class="check"><input type="checkbox" id="wf"${wifi ? " checked" : ""}><span><b>على الواي فاي فقط</b><small>لتوفير باقة البيانات</small></span></label>
      ${notif ? "" : '<p class="note small">الإشعارات متوقفة. <button class="link" id="nt">اسمح بالإشعارات</button> ليصلك إشعار التحديثات ونزول الأسعار.</p>'}</section>
    ${d.updates.length ? `<p><button class="btn primary" id="all">تحديث الكل (${ar(d.updates.length)})</button></p>` : ""}
    ${d.apps.length ? `<div class="list">${d.apps.map(row).join("")}</div>` : '<div class="empty"><p>لا تطبيقات من السوق مثبتة على جهازك بعد.</p><a class="btn" href="/apps">تصفّح التطبيقات</a></div>'}
    <p class="muted small">قائمة تطبيقات جهازك لا تغادر جوالك؛ يسأل السوق فقط عن التطبيقات الموجودة فيه.</p>`;
  $("#au").addEventListener("change", (e) => NATIVE.setAutoUpdate(e.target.checked));
  $("#wf").addEventListener("change", (e) => NATIVE.setWifiOnly(e.target.checked));
  $("#nt")?.addEventListener("click", () => NATIVE.askNotifications());
  $$("[data-open]").forEach((b) => b.addEventListener("click", () => NATIVE.open(b.dataset.open)));
  $$("[data-un]").forEach((b) => b.addEventListener("click", () => NATIVE.uninstall(b.dataset.un)));
  const doUp = async (pkg) => {
    const u = ups.get(pkg);
    const b = $(`[data-up="${pkg}"]`);
    if (b) { b.disabled = true; b.textContent = "…"; }
    try { await nativeInstall({ itemId: u.itemId, pkg, sha: u.sha256, cert: u.cert, title: u.title, vc: u.versionCode }); } catch (e) { fail(e); if (b) b.disabled = false; }
  };
  $$("[data-up]").forEach((b) => b.addEventListener("click", () => doUp(b.dataset.up)));
  $("#all")?.addEventListener("click", async () => { for (const p of ups.keys()) await doUp(p); });
  natListeners.add((e) => {
    const b = e.package && $(`.napp[data-pkg="${e.package}"] .btn`);
    if (e.type === "progress" && b) b.textContent = `${ar(e.pct)}٪`;
    else if (NSTEP[e.type] && b) b.textContent = "…";
    else if (e.type === "installed" && location.pathname === "/account/apps") { toast("تم التحديث ✓", "ok"); myApps(); }
    else if (e.type === "error") { toast(e.message, "err"); if (location.pathname === "/account/apps") myApps(); }
  });
}

async function wishlist() {
  app.innerHTML = nav("/account/wishlist") + '<div class="spin"></div>';
  const d = await api("/api/me/wishlist");
  app.innerHTML = `${nav("/account/wishlist")}<h2>قائمة الأمنيات</h2><p class="muted small">نرسل لك إشعاراً إن انخفض سعر أي عمل هنا أو نُشر عمل «قريباً».</p>
    ${d.items.length ? `<div class="list">${d.items.map((i) => li(i, i.soon ? '<span class="pill info">قريباً</span>' : `<span class="pill">${money(i.price)}</span>`)).join("")}</div>` : '<div class="empty"><p>قائمتك فارغة. اضغط ♡ في صفحة أي عمل لإضافته.</p></div>'}`;
}
async function following() {
  app.innerHTML = nav("/account/following") + '<div class="spin"></div>';
  const d = await api("/api/me/following");
  app.innerHTML = `${nav("/account/following")}<h2>متاجر أتابعها</h2><p class="muted small">يصلك إشعار عند نشر عمل جديد أو صفحة «قريباً» من هذه المتاجر.</p>
    ${d.stores.length ? `<div class="list">${d.stores.map((s) => `<a class="li" href="/store/${esc(s.slug)}">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : '<span class="phs"></span>'}<span><b>${esc(s.store_name)}</b><small>${ar(s.items)} عمل منشور</small></span><span></span></a>`).join("")}</div>` : '<div class="empty"><p>لا تتابع أي متجر بعد.</p></div>'}`;
}

const OSTAT = { awaiting_payment: ["warn", "بانتظار التحويل"], awaiting_verification: ["info", "قيد مطابقة التحويل"], needs_review: ["warn", "قيد المراجعة"], paid: ["ok", "مدفوع"], refunded: ["mute", "مسترد"], cancelled: ["mute", "ملغى"] };
async function orders() {
  app.innerHTML = nav("/account/orders") + '<div class="spin"></div>';
  const d = await api("/api/me/orders");
  app.innerHTML = `${nav("/account/orders")}<h2>طلباتي</h2>${d.orders.length ? `<div class="list">${d.orders.map((o) => `<a class="li" href="/account/orders/${esc(o.number)}">${o.icon ? `<img src="${esc(o.icon)}" alt="">` : '<span class="phs"></span>'}<span><b>${esc(o.title)}</b><small>${esc(o.number)} • ${date(o.created_at)} • ${sdg(o.amount)}</small></span><span class="pill ${OSTAT[o.status][0]}">${OSTAT[o.status][1]}</span></a>`).join("")}</div>` : '<p class="muted">لا طلبات.</p>'}`;
}

async function checkoutView(number) {
  app.innerHTML = '<div class="spin"></div>';
  const { order: o, bank } = await api(`/api/orders/${encodeURIComponent(number)}`);
  const st = OSTAT[o.status];
  let body = "";
  if (o.status === "awaiting_payment") {
    body = `<div class="stepper"><span class="on"></span><span></span><span></span></div>
    <div class="pay"><div class="bank"><small>حوّل بالضبط</small><b style="font-size:26px;color:var(--gold2)">${sdg(o.amount)}</b>
      <small>إلى حساب سوق بشرى الرسمي (${esc(bank.name || "بنكك")})</small><span class="acc">${esc(bank.account || "— سيُضاف من الإدارة —")}</span><small>باسم: ${esc(bank.holder || "—")}</small>
      <small>اكتب في التعليق: <b dir="ltr">${esc(o.number)}</b></small>${bank.note ? `<small class="muted">${esc(bank.note)}</small>` : ""}</div>
      <p class="note">⚠️ هذا الحساب يظهر هنا فقط. لا تحوّل لأي رقم يصلك برسالة أو واتساب. المهلة حتى ${date(o.expires_at, true)}.</p>
      <form class="form" id="proof"><h3>بعد التحويل</h3>
        <label>رقم العملية في إشعار بنكك<input name="ref" required minlength="4" maxlength="40" pattern="[A-Za-z0-9-]+" dir="ltr" inputmode="text"></label>
        <label>اسم صاحب الحساب المحوِّل<input name="payerName" required minlength="3" maxlength="80" value="${esc(me.user.name)}"></label>
        <label>صورة الإشعار <small>اختياري لكنه يسرّع المطابقة</small><input name="receipt" type="file" accept="image/png,image/jpeg,image/webp"></label>
        <button class="btn primary big">أرسل إثبات التحويل</button></form>
      <button class="link" id="cancel">إلغاء الطلب</button></div>`;
  } else if (o.status === "awaiting_verification" || o.status === "needs_review") {
    body = `<div class="stepper"><span class="on"></span><span class="on"></span><span></span></div><p>استلمنا إثبات التحويل (رقم العملية <b dir="ltr">${esc(o.payment_ref || "")}</b>). نطابقه الآن، وسيصلك إشعار فور التأكيد ويظهر العمل في مكتبتك.</p>${o.note ? `<p class="note">${esc(o.note)}</p>` : ""}`;
  } else if (o.status === "paid") {
    body = `<div class="stepper"><span class="on"></span><span class="on"></span><span class="on"></span></div><p>✅ تم الدفع في ${date(o.paid_at, true)}.</p><p><a class="btn primary" href="/${o.type}/${esc(o.slug)}">اذهب للعمل ونزّله</a></p>
      <button class="btn ghost sm" id="refund">طلب استرداد</button><p class="muted small">الاسترداد خلال 7 أيام إن لم يعمل أو اختلف جوهرياً عن وصفه. <a href="/policies/refunds">السياسة</a></p>`;
  } else body = o.note ? `<p class="note">${esc(o.note)}</p>` : "";
  app.innerHTML = `${nav("/account/orders")}<section class="box"><header style="display:flex;gap:12px;align-items:center">${o.icon ? `<img src="${esc(o.icon)}" width="56" height="56" style="border-radius:12px" alt="">` : ""}<div><h1 style="margin:0">${esc(o.title)}</h1><span class="muted">${esc(o.number)}</span> <span class="pill ${st[0]}">${st[1]}</span></div></header>${body}</section>`;
  $("#proof")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button");
    btn.disabled = true;
    try {
      let receiptKey;
      const file = f.receipt.files[0];
      if (file) receiptKey = (await uploadSmall(await shrinkImage(file, 1600), "receipt")).key;
      await api(`/api/orders/${encodeURIComponent(number)}/proof`, { method: "POST", body: { ref: f.ref.value.trim(), payerName: f.payerName.value.trim(), receiptKey } });
      toast("وصل الإثبات. سنؤكد قريباً", "ok");
      checkoutView(number);
    } catch (er) { fail(er); btn.disabled = false; }
  });
  $("#cancel")?.addEventListener("click", async () => { if (!(await dialog({ title: "إلغاء الطلب؟", html: "<p>لا تلغِ إن كنت حوّلت المبلغ فعلاً.</p>", ok: "نعم، ألغِ", okClass: "danger" }))) return; try { await api(`/api/orders/${encodeURIComponent(number)}/cancel`, { method: "POST", body: {} }); checkoutView(number); } catch (er) { fail(er); } });
  $("#refund")?.addEventListener("click", async () => {
    const v = await dialog({ title: "طلب استرداد", fields: [{ name: "reason", label: "السبب", type: "select", options: [["not_working", "لا يعمل على جهازي"], ["not_as_described", "يختلف جوهرياً عن الوصف"], ["damaged", "الكتاب تالف أو ناقص"], ["duplicate", "شراء مكرر / خصم مزدوج"], ["other", "سبب آخر"]] }, { name: "details", label: "اشرح المشكلة (نوع جهازك وما حدث)", type: "textarea", required: true, min: 10 }], ok: "إرسال" });
    if (!v) return;
    try { await api(`/api/orders/${encodeURIComponent(number)}/refund`, { method: "POST", body: v }); toast("وصل طلبك. نرد خلال 3 أيام عمل", "ok"); } catch (er) { fail(er); }
  });
}

async function notifications() {
  const d = await api("/api/me/notifications");
  if (me.unread) api("/api/me/notifications/read", { method: "POST", body: {} }).catch(() => {});
  app.innerHTML = `${nav("/account/notifications")}<h2>الإشعارات</h2>${d.notifications.length ? `<div class="list">${d.notifications.map((n) => `<a class="li" style="grid-template-columns:1fr auto" href="${esc(n.url || "#")}"><span><b>${esc(n.title)}</b><small>${esc(n.body)}</small></span><small>${ago(n.created_at)}</small></a>`).join("")}</div>` : '<p class="muted">لا إشعارات.</p>'}`;
}

async function support() {
  const d = await api("/api/me/tickets");
  app.innerHTML = `${nav("/account/support")}<h2>تذاكر الدعم</h2>
    <form class="form box" id="nt" style="max-width:none"><label>الموضوع<input name="subject" required minlength="3" maxlength="120"></label><label>الرسالة<textarea name="body" required minlength="5"></textarea></label><button class="btn primary">فتح تذكرة</button></form>
    ${d.tickets.map((t) => `<section class="box"><b>${esc(t.subject)}</b> <span class="pill ${t.status === "answered" ? "ok" : t.status === "closed" ? "mute" : "warn"}">${{ open: "مفتوحة", answered: "تم الرد", closed: "مغلقة" }[t.status]}</span>
      ${t.messages.map((m) => `<p class="${m.staff ? "note" : ""}"><small class="muted">${m.staff ? "فريق الدعم" : "أنت"} • ${ago(m.created_at)}</small><br>${esc(m.body)}</p>`).join("")}
      <form class="form" data-t="${esc(t.id)}" style="max-width:none"><textarea name="body" rows="2" required minlength="2" placeholder="ردك"></textarea><button class="btn sm">إرسال</button></form></section>`).join("")}`;
  $("#nt").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/tickets", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); support(); } catch (er) { fail(er); } });
  $$("form[data-t]").forEach((f) => f.addEventListener("submit", async (e) => { e.preventDefault(); try { await api(`/api/me/tickets/${f.dataset.t}`, { method: "POST", body: { body: f.body.value } }); support(); } catch (er) { fail(er); } }));
}

async function settingsView() {
  const s = await api("/api/auth/sessions");
  const push = await pushState().catch(() => ({ supported: false }));
  app.innerHTML = `${nav("/account/settings")}
  <section class="box"><h2>التحقق بخطوتين</h2>${me.user.totp_enabled ? '<p><span class="pill ok">مفعّل</span> حسابك محمي برمز من تطبيق المصادقة.</p>' : '<p class="muted">أضف طبقة حماية: رمز من تطبيق مثل Google Authenticator أو Microsoft Authenticator عند كل دخول.</p><button class="btn primary" id="t2">تفعيل</button><div id="t2box"></div>'}</section>
  <section class="box"><h2>إشعارات الهاتف</h2><p class="muted">تأكيد الشراء، ردود الدعم، وتحديثات ما نزّلته.</p>${push.supported ? `<button class="btn" id="pu">${push.sub ? "الإشعارات مفعّلة — إرسال تجربة" : "تفعيل الإشعارات"}</button>` : '<p class="muted">متصفحك لا يدعم الإشعارات.</p>'}</section>
  <section class="box"><h2>تغيير كلمة المرور</h2><form class="form" id="pw"><label>الحالية<input name="current" type="password" required autocomplete="current-password"></label><label>الجديدة<input name="password" type="password" minlength="10" required autocomplete="new-password"></label><button class="btn">تغيير</button></form></section>
  <section class="box"><h2>الأجهزة المسجّلة</h2><div class="list">${s.sessions.map((x) => `<div class="li" style="grid-template-columns:1fr auto"><span><b>${esc((x.ua || "").replace(/\(.*?\)/g, "").slice(0, 60) || "جهاز")}</b><small>${esc(x.ip || "")} • ${ago(x.created_at)}</small></span>${x.current ? '<span class="pill ok">هذا الجهاز</span>' : ""}</div>`).join("")}</div><button class="btn danger sm" id="ro" style="margin-top:10px">تسجيل الخروج من الأجهزة الأخرى</button></section>`;
  $("#t2")?.addEventListener("click", async () => {
    const d = await api("/api/auth/2fa/setup", { method: "POST", body: {} });
    const { qrSvg } = await import("/assets/qr.js");
    $("#t2box").innerHTML = `<ol><li>افتح تطبيق المصادقة وامسح الرمز، أو <a href="${esc(d.uri)}">اضغط هنا على الجوال</a>.</li><li>أو أدخل المفتاح يدوياً: <code dir="ltr">${esc(d.secret.match(/.{1,4}/g).join(" "))}</code></li></ol><div style="background:#fff;padding:10px;border-radius:12px;width:200px">${qrSvg(d.uri)}</div>
      <form class="form" id="t2f"><label>الرمز من التطبيق<input name="code" inputmode="numeric" maxlength="6" required dir="ltr" autocomplete="one-time-code"></label><button class="btn primary">تأكيد التفعيل</button></form>`;
    $("#t2f").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/auth/2fa/enable", { method: "POST", body: { code: e.target.code.value } }); toast("فُعّل التحقق بخطوتين", "ok"); location.reload(); } catch (er) { fail(er); } });
  });
  $("#pu")?.addEventListener("click", async () => { try { await enablePush({}); const r = await api("/api/push/test", { method: "POST", body: {} }); toast(`أُرسل إشعار تجريبي إلى ${ar(r.devices)} جهاز`, "ok"); } catch (er) { fail(er); } });
  $("#pw").addEventListener("submit", async (e) => { e.preventDefault(); try { await api("/api/auth/password", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); toast("تغيّرت كلمة المرور وخرجنا من الأجهزة الأخرى", "ok"); e.target.reset(); } catch (er) { fail(er); } });
  $("#ro").addEventListener("click", async () => { try { await api("/api/auth/sessions/revoke-others", { method: "POST", body: {} }); toast("تم", "ok"); settingsView(); } catch (er) { fail(er); } });
}

// ------------------------------------------------------------ house-style motion
// The tapped card's icon flies into the item page header (cross-document view transition).
document.addEventListener("click", (e) => {
  const a = e.target.closest("a.card");
  if (!a) return;
  document.querySelectorAll(".card .ic").forEach((x) => (x.style.viewTransitionName = ""));
  const ic = a.querySelector(".ic");
  if (ic) ic.style.viewTransitionName = "bm-hero-icon";
}, true);
window.addEventListener("pageshow", () => document.querySelectorAll(".card .ic").forEach((x) => (x.style.viewTransitionName = "")));

// Header buttons: language (reloads in the other language) and day/night.
const SUN = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>', MOON = '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>';
import("/assets/i18n/client.js").then(({ setLang, setTheme }) => {
  const en = document.documentElement.lang === "en";
  document.querySelectorAll("[data-lang-toggle]").forEach((b) => { b.textContent = en ? "ع" : "EN"; b.onclick = () => setLang(en ? "ar" : "en"); });
  const dark = () => (document.documentElement.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
  const paint = () => document.querySelectorAll("[data-theme-cycle]").forEach((b) => { b.innerHTML = dark() ? SUN : MOON; b.title = dark() ? "الوضع النهاري" : "الوضع الليلي"; });
  document.querySelectorAll("[data-theme-cycle]").forEach((b) => (b.onclick = () => { setTheme(dark() ? "light" : "dark"); paint(); paintTheme(); }));
  paint();
});

// Theme: auto (follows the phone) → light → dark
const themeBtn = document.querySelector("[data-theme-toggle]");
const THEMES = [["", "تلقائي"], ["light", "فاتح"], ["dark", "داكن"]];
function paintTheme() {
  const cur = localStorage.getItem("bm_theme") || "";
  if (themeBtn) themeBtn.textContent = `المظهر: ${THEMES.find((t) => t[0] === cur)[1]}`;
}
themeBtn?.addEventListener("click", () => {
  const cur = localStorage.getItem("bm_theme") || "";
  const next = THEMES[(THEMES.findIndex((t) => t[0] === cur) + 1) % THEMES.length][0];
  if (next) { localStorage.setItem("bm_theme", next); document.documentElement.setAttribute("data-theme", next); }
  else { localStorage.removeItem("bm_theme"); document.documentElement.removeAttribute("data-theme"); }
  paintTheme();
});
paintTheme();

// Welcome sheet on the first visit (after the opening splash), like the apps' onboarding.
const SLIDES = [
  ["ثقة يمكنك التحقق منها", "كل ناشر هنا موثّق الهوية، وكل تطبيق ولعبة وكتاب يُفحص آلياً ثم يراجعه إنسان قبل أن يصلك.", '<svg viewBox="0 0 24 24" class="big"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z" fill="none" stroke="currentColor"/><path d="m8.5 12 2.5 2.5 4.5-5" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"/></svg>'],
  ["بطاقة الثقة لكل عمل", "قبل التنزيل ترى نتيجة الفحص، والأذونات بالعربية، ومكتبات التتبّع، وبصمة التوقيع لتتحقق بنفسك.", '<svg viewBox="0 0 24 24" class="big"><rect x="4" y="3" width="16" height="18" rx="3" fill="none" stroke="currentColor"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-linecap="round"/></svg>'],
  ["ادفع بأمان، أو انشر عملك", "السعر واضح بالجنيه، والدفع داخل المنصة فقط، والاسترداد مكتوب. ولديك تطبيق أو كتاب؟ انشره مجاناً.", '<svg viewBox="0 0 24 24" class="big"><rect x="2.5" y="6" width="19" height="12" rx="2.5" fill="none" stroke="currentColor"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor"/></svg>'],
];
function onboarding() {
  if (localStorage.getItem("bm_seen") || document.body.dataset.page !== "home") return;
  const wrap = document.createElement("div");
  wrap.className = "onb-wrap";
  wrap.innerHTML = '<div class="onb" role="dialog" aria-modal="true" aria-label="مرحباً بك"><button class="skip" type="button">تخطّي</button><div class="slide"></div><div class="foot"><div class="dots"></div><button class="btn primary" type="button">التالي</button></div></div>';
  document.body.append(wrap);
  let i = 0;
  const done = () => { localStorage.setItem("bm_seen", "1"); wrap.classList.remove("on"); setTimeout(() => wrap.remove(), 400); };
  const draw = () => {
    const [t, p, art] = SLIDES[i];
    wrap.querySelector(".slide").outerHTML = `<div class="slide"><div class="art"><i></i><i></i>${art}</div><h2>${t}</h2><p>${p}</p></div>`;
    wrap.querySelector(".dots").innerHTML = SLIDES.map((_, n) => `<i class="${n === i ? "on" : ""}"></i>`).join("");
    wrap.querySelector(".foot .btn").textContent = i === SLIDES.length - 1 ? "ابدأ التصفح" : "التالي";
  };
  draw();
  wrap.querySelector(".skip").addEventListener("click", done);
  wrap.querySelector(".foot .btn").addEventListener("click", () => (i < SLIDES.length - 1 ? (i++, draw()) : done()));
  wrap.addEventListener("click", (e) => { if (e.target === wrap) done(); });
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add("on")));
}
setTimeout(onboarding, document.documentElement.classList.contains("splashing") ? 2300 : 400);

// Banner carousel: live "n/total" counter while swiping, gentle autoplay that stops on touch.
document.querySelectorAll(".banners").forEach((b) => {
  const track = b.querySelector(".btrack"), slides = [...b.querySelectorAll(".bslide")], count = b.querySelector(".bcount b");
  if (!track || slides.length < 2) return;
  const en = document.documentElement.lang === "en";
  const fmt = (n) => n.toLocaleString(en ? "en-GB" : "ar-EG");
  const current = () => { const w = slides[0].getBoundingClientRect().width + 12; return Math.min(slides.length - 1, Math.round(Math.abs(track.scrollLeft) / w)); };
  track.addEventListener("scroll", () => { if (count) count.textContent = fmt(current() + 1); }, { passive: true });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let timer = setInterval(() => {
    const next = (current() + 1) % slides.length;
    slides[next].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  }, 5500);
  const stop = () => { clearInterval(timer); timer = null; };
  ["pointerdown", "touchstart", "wheel", "keydown"].forEach((ev) => track.addEventListener(ev, stop, { passive: true, once: true }));
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
});
