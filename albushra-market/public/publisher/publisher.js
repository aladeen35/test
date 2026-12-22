// Publisher portal (hash routes): onboarding, verification, publishing wizard, releases, earnings.
import { $, $$, esc, ar, money, sdg, size, date, ago, api, toast, dialog, uploadSmall, shrinkImage, enablePush, ApiError, STAGE_AR, RISK_AR, TYPE_AR } from "/assets/lib.js";

const view = $("#view");
let me, ov, cats = [];
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

function fail(e) {
  if (e instanceof ApiError && e.data && e.data.login) { location.href = `/login?next=${encodeURIComponent("/publisher" + location.hash)}`; return; }
  toast(e.message, "err");
}
const NAV = [["#/", "الرئيسية"], ["#/stats", "الإحصاءات"], ["#/new", "عمل جديد"], ["#/reviews", "التقييمات"], ["#/offers", "العروض"], ["#/promote", "الترويج"], ["#/verify", "التوثيق"], ["#/earnings", "الأرباح والسحب"], ["#/store", "ملف المتجر"]];
function nav() {
  const h = location.hash || "#/";
  $("#pnav").innerHTML = NAV.map(([k, t]) => `<a href="${k}"${h === k || (k !== "#/" && h.startsWith(k)) ? ' aria-current="page"' : ""}>${t}</a>`).join("") + '<a href="/account">حسابي</a><span class="hbtns"><button class="hbtn" type="button" data-lang-toggle>EN</button><button class="hbtn" type="button" data-theme-cycle>☾</button></span>';
  import("/assets/i18n/client.js").then(({ setLang, setTheme }) => {
    const en = document.documentElement.lang === "en";
    $$("[data-lang-toggle]").forEach((b) => { b.textContent = en ? "ع" : "EN"; b.onclick = () => setLang(en ? "ar" : "en"); });
    const dark = () => (document.documentElement.getAttribute("data-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
    $$("[data-theme-cycle]").forEach((b) => { b.textContent = dark() ? "☀" : "☾"; b.onclick = () => { setTheme(dark() ? "light" : "dark"); b.textContent = dark() ? "☀" : "☾"; }; });
  });
}

async function boot() {
  try {
    me = await api("/api/auth/me");
    if (!me.user) return (location.href = `/login?next=${encodeURIComponent("/publisher" + location.hash)}`);
    cats = (await api("/api/categories")).categories;
    window.addEventListener("hashchange", route);
    route();
  } catch (e) { fail(e); }
}
async function route() {
  nav();
  view.innerHTML = '<div class="spin"></div>';
  const h = location.hash.slice(1) || "/";
  try {
    ov = await api("/api/publisher/overview");
    if (h === "/") return home();
    if (h === "/store") return store();
    if (h === "/verify") return verify();
    if (h === "/new") return newItem();
    if (h === "/earnings") return earnings();
    if (h === "/reviews") return reviewsView();
    if (h === "/stats" || h.startsWith("/stats?")) return statsView(Number(new URLSearchParams(h.split("?")[1] || "").get("days")) || 30);
    if (h === "/offers") return offersView();
    if (h === "/promote") return promoteView();
    let m;
    if ((m = h.match(/^\/(?:edit|releases)\/([\w]+)(?:\/(\w+))?$/))) return editor(m[1], m[2] || "file");
    if ((m = h.match(/^\/item\/(\w+)\/update$/))) { const d = await api(`/api/publisher/items/${m[1]}/versions`, { method: "POST", body: {} }); location.hash = `#/edit/${d.versionId}`; return; }
    home();
  } catch (e) { view.innerHTML = `<div class="empty"><p>${esc(e.message)}</p></div>`; fail(e); }
}

function readiness() {
  const p = ov.publisher, u = ov.user;
  const kycI = ov.kyc.find((k) => k.kind === "identity");
  const kycP = ov.kyc.find((k) => k.kind === "payout");
  return [
    { done: u.email_verified, t: "تأكيد البريد", s: "رمز من 6 أرقام", href: "/verify?next=/publisher" },
    { done: u.totp_enabled, t: "التحقق بخطوتين", s: "إلزامي للناشرين لحماية أرباحك", href: "/account/settings" },
    { done: !!p && !!p.whatsapp, t: "ملف المتجر ورقم واتساب", s: p && !p.whatsapp ? "أضف رقم واتساب (إجباري) ومعرّف تلجرام (اختياري)" : "الاسم والرابط والشعار والنبذة وواتساب", href: "#/store" },
    { done: p && p.level >= 2, t: "التوثيق: الهوية ووسيلة استلام الأرباح — طلب واحد", s: kycI ? (kycI.status === "pending" ? "قيد المراجعة — نرد خلال 48 ساعة عمل" : kycI.status === "rejected" ? `لم يُعتمد: ${kycI.reason || ""}` : p && p.level >= 3 ? "" : "") : "شرط إرسال أي عمل للمراجعة؛ وسيلة الاستلام معه لمن سيبيع", href: "#/verify", warn: kycI && kycI.status === "rejected" },
  ];
}

function home() {
  const steps = readiness();
  const cur = steps.findIndex((s) => !s.done && !s.optional);
  const p = ov.publisher;
  const items = ov.items;
  const live = items.filter((i) => i.status === "published");
  view.innerHTML = `<h1 style="margin-top:18px">${p ? esc(p.store_name) : "ابدأ النشر على سوق بشرى"}</h1>
    ${p && p.level >= 2 ? `<p class="muted">ناشر موثّق • <a href="/store/${esc(p.slug)}">صفحة متجرك للجمهور</a></p>` : '<p class="muted">النشر مجاني. لا نقبل أي عمل قبل توثيق هوية صاحب المتجر، وهذا ما يجعل الناس يثقون بأعمالك.</p>'}
    ${cur >= 0 || steps.some((s) => !s.done) ? `<div class="steps-v">${steps.map((s, i) => `<a class="sv ${s.done ? "done" : i === cur ? "cur" : ""}" href="${s.href}"><span class="n">${s.done ? "✓" : ar(i + 1)}</span><span><b>${s.t}</b>${s.optional ? ' <span class="pill mute">اختياري</span>' : ""}<small>${esc(s.s)}</small></span><span>${s.done ? "" : "←"}</span></a>`).join("")}</div>` : ""}
    <div class="kpis"><div class="kpi"><small>أعمال منشورة</small><b>${ar(live.length)}</b></div><div class="kpi"><small>التنزيلات</small><b>${ar(items.reduce((a, i) => a + i.downloads, 0))}</b></div>
      <div class="kpi"><small>قيد المراجعة</small><b>${ar(items.filter((i) => i.latest && ["scanning", "human_review"].includes(i.latest.stage)).length)}</b></div><div class="kpi"><small>العمولة</small><b>${ar(ov.commission)}٪</b><small>على المدفوع فقط</small></div></div>
    <header class="ph"><h2 style="margin:0">أعمالي وحالة المراجعة</h2><a class="btn primary" href="#/new">+ عمل جديد</a></header>
    ${items.length ? `<div class="list">${items.map((i) => { const st = i.latest ? STAGE_AR[i.latest.stage] : ["mute", "—"]; return `<a class="li" href="#/edit/${esc(i.latest?.id)}">${i.icon ? `<img src="${esc(i.icon)}" alt="">` : '<span class="phs"></span>'}<span><b>${esc(i.title)}</b><small>${TYPE_AR[i.type]} • ${money(i.price)} • ${ar(i.downloads)} تنزيل${i.status === "published" ? " • منشور" : ""}</small></span><span style="display:grid;gap:4px;justify-items:end"><span class="pill ${st[0]}">${st[1]}</span>${i.status === "published" && i.latest && ["approved"].includes(i.latest.stage) ? `<button class="btn sm" data-upd="${esc(i.id)}">تحديث</button>` : ""}${!i.published_at && p && p.level >= 2 ? (i.prereg_status === "approved" ? `<span class="pill info">قريباً • ${ar(i.prereg_count)} مسجّل</span>` : i.prereg_status === "requested" ? '<span class="pill warn">«قريباً» قيد الاعتماد</span>' : `<button class="btn sm ghost" data-prereg="${esc(i.id)}">صفحة «قريباً»</button>`) : ""}</span></a>`; }).join("")}</div>` : '<div class="empty"><p>لا أعمال بعد.</p></div>'}`;
  $$("[data-upd]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); location.hash = `#/item/${b.dataset.upd}/update`; }));
  $$("[data-prereg]").forEach((b) => b.addEventListener("click", async (e) => {
    e.preventDefault();
    const ok = await dialog({ title: "صفحة «قريباً» والتسجيل المسبق", html: "<p>ننشر صفحة للعمل قبل اكتمال المراجعة، يضغط فيها الناس «سجّل مسبقاً» ويصلهم إشعار لحظة النشر. يظهر الاسم والوصف والأيقونة واللقطات من مسودتك الحالية بعد اعتماد فريق المحتوى.</p><p class='muted small'>لا يمكن تنزيل أي ملف قبل اجتياز الفحص والمراجعة.</p>", ok: "اطلب الاعتماد" });
    if (!ok) return;
    try { await api(`/api/publisher/items/${b.dataset.prereg}/prereg`, { method: "POST", body: {} }); toast("أُرسل الطلب لفريق المحتوى", "ok"); route(); } catch (er) { fail(er); }
  }));
}

function store() {
  const p = ov.publisher || {};
  view.innerHTML = `<h1 style="margin-top:18px">ملف المتجر</h1><form class="form box" id="f" style="max-width:640px">
    <label>اسم المتجر<input name="storeName" required minlength="2" maxlength="60" value="${esc(p.store_name || "")}" ${p.level >= 2 ? "readonly" : ""}></label>
    <label>رابط المتجر <small>حروف إنجليزية صغيرة وأرقام وشرطة — albushra.app/store/<b id="sl">${esc(p.slug || "...")}</b></small><input name="slug" required pattern="[a-z0-9][a-z0-9-]{1,38}[a-z0-9]" dir="ltr" value="${esc(p.slug || "")}" ${p.level >= 2 ? "readonly" : ""}></label>
    <label>نبذة<textarea name="bio" maxlength="1000">${esc(p.bio || "")}</textarea></label>
    <label>رقم واتساب <small>إجباري — نتواصل معك عليه بشأن أعمالك ومدفوعاتك</small><input name="whatsapp" type="tel" required pattern="\\+?[1-9][0-9 ]{7,17}" dir="ltr" placeholder="+249912345678" value="${esc(p.whatsapp || "")}" autocomplete="tel"></label>
    <label>معرّف تلجرام <small>اختياري</small><input name="telegram" dir="ltr" placeholder="@username" value="${esc(p.telegram || "")}"></label>
    <label>الموقع الرسمي (اختياري)<input name="website" type="url" pattern="https://.+" dir="ltr" placeholder="https://" value="${esc(p.website || "")}"></label>
    <div><b>الشعار</b><div style="display:flex;gap:12px;align-items:center;margin-top:6px"><img class="icon-prev" id="lg" src="${esc(p.logo || "/assets/brand/mark-192.png")}" alt=""><input type="file" id="logo" accept="image/png,image/jpeg,image/webp"></div></div>
    ${p.level >= 2 ? '<p class="note small">اسم ورابط المتجر الموثّق لا يتغيران إلا عبر الدعم (حماية من الانتحال).</p>' : '<p class="muted small">اسم يشبه علامة معروفة (جوجل، واتساب، البشرى...) يحتاج إثبات حق استخدامها.</p>'}
    <button class="btn primary">حفظ</button></form>`;
  if (p.level >= 2) tokensBox();
  let logoKey;
  $("[name=slug]").addEventListener("input", (e) => ($("#sl").textContent = e.target.value || "..."));
  $("#logo").addEventListener("change", async (e) => { try { const f = await shrinkImage(e.target.files[0], 512); const d = await uploadSmall(f, "logo"); logoKey = d.key; $("#lg").src = d.url; } catch (er) { fail(er); } });
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { const d = await api("/api/publisher/profile", { method: "POST", body: { ...Object.fromEntries(new FormData(e.target)), logoKey } }); toast(d.flagged ? "حُفظ. الاسم يشبه علامة معروفة وسيراجعه فريق التوثيق" : "حُفظ ملف المتجر", "ok"); location.hash = "#/"; } catch (er) { fail(er); }
  });
}

async function tokensBox() {
  const box = document.createElement("section");
  box.className = "box";
  box.style.maxWidth = "640px";
  view.append(box);
  const draw = async () => {
    const d = await api("/api/publisher/tokens");
    box.innerHTML = `<h2>مفاتيح النشر الآلي</h2><p class="muted small">لنشر أعمالك وتحديثاتها تلقائياً من GitHub Actions. المفتاح يرفع وينشئ مسودات ويرسل للمراجعة فقط — لا يسحب أموالاً ولا يغيّر التوثيق أو وسيلة الاستلام. يظهر مرة واحدة فقط.</p>
      ${d.tokens.length ? `<table class="t"><thead><tr><th>الاسم</th><th>ينتهي</th><th>آخر استخدام</th><th></th></tr></thead><tbody>${d.tokens.map((t) => `<tr><td>${esc(t.name)}<br><code dir="ltr">${esc(t.prefix)}…</code></td><td>${t.revoked_at ? '<span class="pill mute">ملغى</span>' : date(t.expires_at)}</td><td>${t.last_used_at ? ago(t.last_used_at) : "—"}</td><td>${t.revoked_at ? "" : `<button class="btn sm danger" data-rv="${t.id}">إلغاء</button>`}</td></tr>`).join("")}</tbody></table>` : ""}
      <button class="btn" id="nt" style="margin-top:10px">مفتاح جديد</button>`;
    $$("[data-rv]", box).forEach((b) => b.addEventListener("click", async () => { if (await dialog({ title: "إلغاء المفتاح؟", html: "<p>أي سير عمل يستخدمه سيتوقف فوراً.</p>", ok: "إلغاء المفتاح", okClass: "danger" })) { await api(`/api/publisher/tokens/${b.dataset.rv}/revoke`, { method: "POST", body: {} }); draw(); } }));
    $("#nt", box).addEventListener("click", async () => {
      const v = await dialog({ title: "مفتاح نشر آلي جديد", fields: [{ name: "name", label: "الاسم", required: true, value: "GitHub Actions" }, { name: "days", label: "الصلاحية", type: "select", options: [[90, "90 يوماً"], [30, "30 يوماً"], [180, "180 يوماً"], [365, "سنة"]] }, { name: "code", label: "رمز التحقق بخطوتين", required: true, inputmode: "numeric", max: 6, dir: "ltr", autocomplete: "one-time-code" }], ok: "إنشاء" });
      if (!v) return;
      try {
        const r = await api("/api/publisher/tokens", { method: "POST", body: v });
        await dialog({ title: "انسخ المفتاح الآن", html: `<p class="note">لن يظهر مرة أخرى. ضعه في GitHub ← Settings ← Secrets and variables ← Actions باسم <code dir="ltr">MARKET_PUBLISHER_TOKEN</code>.</p><textarea readonly rows="3" dir="ltr" style="font-family:monospace" id="tk">${esc(r.token)}</textarea><button type="button" class="btn sm" id="cp">نسخ</button>`, ok: "نسخته", cancel: "" });
        draw();
      } catch (e) { fail(e); }
    });
    document.addEventListener("click", (e) => { if (e.target.id === "cp") navigator.clipboard.writeText($("#tk").value).then(() => toast("نُسخ")); }, { once: true });
  };
  draw().catch(fail);
}

async function verify() {
  const p = ov.publisher;
  const kycI = ov.kyc.find((k) => k.kind === "identity");
  const kycP = ov.kyc.find((k) => k.kind === "payout");
  let html = `<h1 style="margin-top:18px">التوثيق</h1>`;
  if (!p) { view.innerHTML = html + '<p>أنشئ <a href="#/store">ملف المتجر</a> أولاً.</p>'; return; }
  html += `<section class="box"><h2>توثيق المتجر — الهوية ووسيلة الاستلام في طلب واحد ${p.level >= 2 ? '<span class="pill ok">موثّق</span>' : ""}</h2>`;
  if (p.level >= 2) html += `<p>وُثّقت هويتك في ${date(p.verified_at)}. شارة «ناشر موثّق» ظاهرة في متجرك.</p>`;
  else if (kycI && kycI.status === "pending") html += "<p>طلبك قيد المراجعة. سيصلك إشعار بالقرار، والهدف 48 ساعة عمل.</p>";
  else html += `${kycI && kycI.status === "rejected" ? `<p class="note">لم يُعتمد طلبك السابق: ${esc(kycI.reason || "")}. صحّح وأعد التقديم.</p>` : ""}
    <p class="muted">طلب واحد يكفي: وثيقة رسمية سارية + سيلفي حي تحمل فيه ورقة مكتوب عليها رمز نعطيك إياه الآن + رقم واتساب + وسيلة استلام الأرباح (لمن سيبيع). الصور تُرفع داخل المنصة فقط، ويصلك إشعار عند فتحها، وتُحذف بعد القرار.</p>
    <button class="btn primary" id="start">بدء التوثيق</button><div id="kyc"></div>`;
  html += `</section><section class="box"><h2>وسيلة استلام الأرباح ${p.level >= 3 ? '<span class="pill ok">موثّقة</span>' : ""}</h2>
    ${p.level >= 3 ? `<p>${esc(p.payout?.holder || "")} • ${esc(p.payout?.account || "")}</p>` : ""}
    ${kycP && kycP.status === "pending" ? "<p>طلب وسيلة الاستلام قيد المراجعة.</p>" : p.level >= 2 ? `<p class="muted">${p.level >= 3 ? "تغيير الوسيلة يجمّد السحب 7 أيام حمايةً لك." : `لم تُضف وسيلة استلام بعد. أضفها لتبيع وتسحب: حساب باسم ${esc(p.legal_name || "")} حرفياً.`}</p><button class="btn" id="payout">${p.level >= 3 ? "تغيير وسيلة الاستلام" : "إضافة وسيلة استلام"}</button>` : '<p class="muted">تُرسل مع طلب التوثيق أعلاه.</p>'}
    </section>`;
  view.innerHTML = html;
  $("#start")?.addEventListener("click", startKyc);
  $("#payout")?.addEventListener("click", payoutForm);
}

async function startKyc() {
  let st;
  try { st = await api("/api/publisher/kyc/start", { method: "POST", body: {} }); } catch (e) { return fail(e); }
  $("#start").remove();
  $("#kyc").innerHTML = `<form class="form" id="kf" style="max-width:640px;margin-top:12px">
    <h3>1) بياناتك كما في الوثيقة</h3>
    <label>الاسم القانوني الكامل<input name="legalName" required minlength="6" maxlength="120"></label>
    <label>تاريخ الميلاد<input name="birthDate" type="date" required></label>
    <label>بلد الإقامة<input name="country" required value="السودان"></label><label>المدينة<input name="city" required></label>
    <label>العنوان<input name="address" required minlength="4"></label>
    <label>رقم واتساب <small>إجباري، بالصيغة الدولية</small><input name="whatsapp" type="tel" required dir="ltr" placeholder="+249912345678" value="${esc(ov.publisher.whatsapp || "")}" autocomplete="tel"></label>
    <label>معرّف تلجرام <small>اختياري</small><input name="telegram" dir="ltr" placeholder="@username" value="${esc(ov.publisher.telegram || "")}"></label>
    <h3>2) الوثيقة</h3>
    <label>النوع<select name="docType" required id="dt"><option value="national_id">بطاقة/رقم وطني</option><option value="passport">جواز سفر</option><option value="residence">إقامة/هوية بلد الإقامة</option></select></label>
    <label>رقم الوثيقة<input name="docNumber" required minlength="5" maxlength="30" dir="ltr"></label>
    <label>تاريخ الانتهاء<input name="docExpiry" type="date" required></label>
    <label>صورة وجه الوثيقة <small>ملونة وواضحة وكاملة الحواف — لا صورة شاشة</small><input type="file" name="front" accept="image/*" capture="environment" required></label>
    <label id="backL">صورة ظهر الوثيقة<input type="file" name="back" accept="image/*" capture="environment"></label>
    <h3>3) السيلفي الحي</h3><p class="muted">اكتب هذا الرمز بخط واضح على ورقة، وامسكها بجانب وجهك، والتقط صورة الآن بالكاميرا الأمامية:</p>
    <div class="challenge">${esc(st.challenge)}</div>
    <label>السيلفي<input type="file" name="selfie" accept="image/*" capture="user" required></label>
    <h3>4) وسيلة استلام الأرباح <small class="muted">في نفس الطلب — لا طلب ثانٍ</small></h3>
    <label class="check"><input type="checkbox" name="skipPayout" id="skp"><span>سأنشر أعمالاً مجانية فقط الآن (أضيف وسيلة الاستلام لاحقاً)</span></label>
    <div id="pay" style="display:grid;gap:14px">
      <p class="muted small">للبيع والسحب: حساب باسمك كما في الوثيقة حرفياً، مع لقطة أو كشف يظهر فيه الاسم ورقم الحساب.</p>
      <label>الوسيلة<select name="payoutMethod"><option value="bankak">بنكك (بنك الخرطوم)</option><option value="bank">حساب بنكي آخر</option><option value="wallet">محفظة إلكترونية</option></select></label>
      <label>اسم البنك/المحفظة<input name="payoutBank"></label>
      <label>اسم صاحب الحساب<input name="payoutHolder" minlength="6" maxlength="120" id="ph"></label>
      <label>رقم الحساب<input name="payoutAccount" minlength="5" maxlength="40" dir="ltr"></label>
      <label>إثبات ملكية الحساب<input type="file" name="payoutProof" accept="image/*"></label>
    </div>
    <label class="check"><input type="checkbox" name="declare" required><span>أقرّ أن البيانات صحيحة وتخصني، وأن الحساب شخصي غير قابل للبيع أو النقل، وأوافق على <a href="/policies/publisher" target="_blank">اتفاقية الناشر</a> و<a href="/policies/content" target="_blank">سياسة المحتوى</a>.</span></label>
    <div class="bar" hidden id="kb"><i></i></div><button class="btn primary big">إرسال للتوثيق</button></form>`;
  $("#dt").addEventListener("change", (e) => ($("#backL").hidden = e.target.value === "passport"));
  const syncPay = () => { const skip = $("#skp").checked; $("#pay").hidden = skip; $$("#pay input:not([name=payoutBank]), #pay select").forEach((x) => (x.required = !skip)); };
  $("#skp").addEventListener("change", syncPay); syncPay();
  $("[name=legalName]").addEventListener("input", (e) => { if (!$("#ph").dataset.touched) $("#ph").value = e.target.value; });
  $("#ph").addEventListener("input", () => ($("#ph").dataset.touched = "1"));
  $("#kf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button.primary"), bar = $("#kb");
    btn.disabled = true; bar.hidden = false;
    try {
      const up = async (inp, n) => { const file = inp.files[0]; if (!file) return undefined; const k = (await uploadSmall(await shrinkImage(file, 2000, 0.9), "kyc")).key; $("i", bar).style.width = `${n}%`; return k; };
      const frontKey = await up(f.front, 25), backKey = f.docType.value === "passport" ? undefined : await up(f.back, 50), selfieKey = await up(f.selfie, 75);
      if (f.docType.value !== "passport" && !backKey) throw new Error("أرفق صورة ظهر الوثيقة");
      const skipPayout = f.skipPayout.checked;
      const payoutProofKey = skipPayout ? undefined : await up(f.payoutProof, 95);
      if (!skipPayout && !payoutProofKey) throw new Error("أرفق إثبات ملكية حساب الاستلام");
      const b = Object.fromEntries(new FormData(f));
      delete b.front; delete b.back; delete b.selfie; delete b.payoutProof;
      await api("/api/publisher/kyc/submit", { method: "POST", body: { ...b, skipPayout, declare: f.declare.checked, caseId: st.caseId, frontKey, backKey, selfieKey, payoutProofKey } });
      toast("وصل طلب التوثيق. سنبلغك بالقرار", "ok");
      route();
    } catch (er) { fail(er); btn.disabled = false; }
  });
}

async function payoutForm() {
  const v = await dialog({ title: "وسيلة استلام الأموال", html: '<p class="muted small">يجب أن يطابق اسم صاحب الحساب اسم هويتك الموثّقة حرفياً. أرفق لقطة/كشف يظهر فيه الاسم ورقم الحساب.</p><label>إثبات ملكية الحساب<input type="file" id="pp" accept="image/*" required></label>', fields: [
    { name: "method", label: "الوسيلة", type: "select", options: [["bankak", "بنكك (بنك الخرطوم)"], ["bank", "حساب بنكي آخر"], ["wallet", "محفظة إلكترونية"]] },
    { name: "bankName", label: "اسم البنك/المحفظة" }, { name: "holder", label: "اسم صاحب الحساب", required: true, min: 6, value: ov.publisher.legal_name || "" },
    { name: "account", label: "رقم الحساب", required: true, min: 5, dir: "ltr" }, { name: "code", label: "رمز التحقق بخطوتين", required: true, inputmode: "numeric", max: 6, dir: "ltr", autocomplete: "one-time-code" }], ok: "إرسال للمراجعة" });
  if (!v) return;
  toast("اختر صورة الإثبات…");
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*";
  inp.onchange = async () => {
    try { const k = (await uploadSmall(await shrinkImage(inp.files[0], 2000), "kyc")).key; const d = await api("/api/publisher/payout-method", { method: "POST", body: { ...v, proofKey: k } }); toast(d.nameMatch ? "أُرسلت للمراجعة" : "أُرسلت. ⚠️ الاسم لا يطابق الهوية وقد تُرفض", d.nameMatch ? "ok" : "err"); route(); } catch (e) { fail(e); }
  };
  inp.click();
}

function newItem() {
  const can = ov.publisher;
  view.innerHTML = `<h1 style="margin-top:18px">عمل جديد</h1>${!can ? '<p class="note">أنشئ <a href="#/store">ملف المتجر</a> أولاً.</p>' : ""}
    ${can && ov.publisher.level < 2 ? '<p class="note">يمكنك تجهيز المسودة الآن، لكن الإرسال للمراجعة يتطلب <a href="#/verify">توثيق هويتك</a>.</p>' : ""}
    <form class="form box" id="f"><fieldset style="border:0;padding:0;display:grid;gap:10px"><legend><b>نوع المحتوى</b></legend>
      <div class="seg" style="width:max-content">${[["app", "تطبيق"], ["game", "لعبة"], ["book", "كتاب PDF"]].map(([k, t], i) => `<label style="display:inline-flex;gap:6px;padding:8px 14px;cursor:pointer"><input type="radio" name="type" value="${k}" ${i === 0 ? "checked" : ""}>${t}</label>`).join("")}</div></fieldset>
      <label>الفئة<select name="category" id="cat" required></select></label>
      <label>الاسم <small>2–120 حرفاً</small><input name="title" required minlength="2" maxlength="120"></label>
      <button class="btn primary" ${can ? "" : "disabled"}>إنشاء المسودة ←</button></form>`;
  const fill = () => { const t = $("[name=type]:checked").value; $("#cat").innerHTML = cats.filter((c) => c.type === t).map((c) => `<option value="${c.slug}">${esc(c.name_ar)}</option>`).join(""); };
  $$("[name=type]").forEach((r) => r.addEventListener("change", fill)); fill();
  $("#f").addEventListener("submit", async (e) => { e.preventDefault(); try { const d = await api("/api/publisher/items", { method: "POST", body: Object.fromEntries(new FormData(e.target)) }); location.hash = `#/edit/${d.versionId}/file`; } catch (er) { fail(er); } });
}

// ---------------------------------------------------------------- editor
const TRACK = [["submitted", "استلام"], ["scanning", "فحص آلي"], ["human_review", "مراجعة بشرية"], ["decision", "القرار"], ["published", "النشر"]];
function trackHtml(v) {
  const st = v.stage;
  const idx = { draft: -1, scanning: 1, auto_rejected: 1, human_review: 2, changes_requested: 3, rejected: 3, approved: 4, superseded: 4 }[st];
  const fail = ["auto_rejected", "rejected", "changes_requested"].includes(st);
  return `<div class="track">${TRACK.map(([, t], i) => `<div class="${i < idx || (i === idx && st === "approved") ? "done" : i === idx ? (fail ? "fail" : "cur") : ""}"><i></i>${t}</div>`).join("")}</div>`;
}

async function editor(vid, tab) {
  const { version: v } = await api(`/api/publisher/versions/${vid}`);
  const editable = ["draft", "changes_requested"].includes(v.stage);
  const m = v.meta;
  const isBook = v.type === "book";
  const st = STAGE_AR[v.stage];
  const tabs = [["file", isBook ? "ملف الكتاب" : "ملف APK", !!v.file], ["details", "البيانات", !!(m.description && m.description.length >= 10)], ["media", "الوسائط", !!m.icon], ["own", "الملكية والإرسال", !!(v.ownership.note || v.ownership.playUrl || v.ownership.repoUrl)]];
  let body = `<nav class="crumbs"><a href="#/">أعمالي</a> ‹ ${esc(m.title || v.itemTitle)}</nav>
    <header class="ph"><h1 style="margin:0">${esc(m.title || v.itemTitle)} <small class="muted">${TYPE_AR[v.type]} • إصدار #${ar(v.seq)}</small></h1><span class="pill ${st[0]}">${st[1]}</span></header>
    ${v.stage !== "draft" ? trackHtml(v) : ""}
    ${v.reason ? `<p class="note"><b>${v.stage === "approved" ? "ملاحظة المراجع" : "سبب القرار"}:</b> ${esc(v.reason)}</p>` : ""}
    ${v.findings.length ? `<details class="box" ${["auto_rejected", "changes_requested"].includes(v.stage) ? "open" : ""}><summary><b>نتيجة الفحص الآلي</b> ${v.risk ? `<span class="pill ${RISK_AR[v.risk][0]}">${RISK_AR[v.risk][1]}</span>` : ""}</summary><ul class="findings">${v.findings.map((f) => `<li class="${f.level}">${esc(f.ar)}</li>`).join("")}</ul></details>` : ""}
    ${v.stage === "approved" && v.itemSlug ? `<p><a class="btn" href="/${v.type}/${esc(v.itemSlug)}">عرض الصفحة العامة</a></p>` : ""}
    ${["scanning", "human_review", "changes_requested"].includes(v.stage) && v.stage !== "changes_requested" ? '<p><button class="btn ghost sm" id="wd">سحب الإصدار للتعديل</button></p>' : ""}`;
  if (editable) body += `<nav class="wiz-tabs">${tabs.map(([k, t, ok]) => `<a href="#/edit/${vid}/${k}"${k === tab ? ' aria-current="page"' : ""} class="${ok ? "ok" : ""}">${t}</a>`).join("")}</nav><div id="pane" class="box"></div>`;
  else body += readonly(v);
  view.innerHTML = body;
  $("#wd")?.addEventListener("click", async () => { if (await dialog({ title: "سحب الإصدار؟", html: "<p>سيعود مسودة ويخرج من طابور المراجعة.</p>", ok: "سحب" })) { try { await api(`/api/publisher/versions/${vid}/withdraw`, { method: "POST", body: {} }); route(); } catch (e) { fail(e); } } });
  if (!editable) return;
  const pane = $("#pane");
  const save = async (patch) => { await api(`/api/publisher/versions/${vid}`, { method: "PUT", body: patch }); };
  if (tab === "file") filePane(pane, v, isBook);
  if (tab === "details") detailsPane(pane, v, isBook, save);
  if (tab === "media") mediaPane(pane, v, isBook, save);
  if (tab === "own") ownPane(pane, v, isBook, save);
}

function readonly(v) {
  const m = v.meta;
  return `<section class="box"><h2>ما أرسلته</h2><dl class="kv">
    <div><dt>الملف</dt><dd>${esc(v.file?.name || "—")} • ${size(v.file?.size)}</dd></div>
    ${v.package ? `<div><dt>اسم الحزمة</dt><dd dir="ltr">${esc(v.package)}</dd></div>` : ""}
    ${v.versionName ? `<div><dt>الإصدار</dt><dd>${esc(v.versionName)} (${ar(v.versionCode)})</dd></div>` : ""}
    <div><dt>السعر</dt><dd>${money(m.price)}</dd></div><div><dt>أُرسل</dt><dd>${date(v.submittedAt, true)}</dd></div></dl>
    ${v.cert ? `<p class="small muted">بصمة التوقيع:</p><p class="hash">${esc(v.cert)}</p>` : ""}
    ${v.file?.sha256 ? `<p class="small muted">بصمة الملف:</p><p class="hash">${esc(v.file.sha256)}</p>` : ""}
    ${v.permissions.length ? `<details><summary>الأذونات المستخرجة (${ar(v.permissions.length)})</summary><ul class="findings">${v.permissions.map((p) => `<li class="${p.level === "critical" ? "red" : p.level === "high" ? "yellow" : "ok"}">${esc(p.ar)} <code dir="ltr">${esc(p.short)}</code></li>`).join("")}</ul></details>` : ""}</section>
    <section class="box"><h2>السجل</h2><ul class="findings">${v.timeline.map((t) => `<li class="info">${esc(ACT[t.action] || t.action)} — ${date(t.created_at, true)}</li>`).join("")}</ul></section>`;
}
const ACT = { "version.submitted": "أُرسل للمراجعة", "scan.done": "انتهى الفحص الآلي", "review.claimed": "استلمه مراجع", "review.approved": "اعتُمد ونُشر", "review.rejected": "رُفض", "review.changes_requested": "طُلب تعديل", "version.file_uploaded": "رُفع الملف", "version.withdrawn": "سُحب للتعديل", "review.opened": "فتحه مراجع", "review.file_downloaded": "نزّل المراجع الملف للتجربة", "review.released": "أُعيد للطابور" };

function filePane(pane, v, isBook) {
  pane.innerHTML = `<h2>${isBook ? "ملف الكتاب: PDF، أو MP3 للكتاب الصوتي" : "ملف التوزيع (APK موقّع بمفتاحك)"}</h2>${isBook ? '<p class="muted small">الكتاب الصوتي: ملف MP3 واحد. يسمع غير المشترين أول 10٪ (حتى 5 دقائق) عيّنةً مجانية.</p>' : ""}
    ${v.file ? `<p>الملف الحالي: <b>${esc(v.file.name)}</b> • ${size(v.file.size)}</p>` : ""}
    ${v.lockedPackage ? `<p class="note small">هذا تحديث: يجب أن يحمل الحزمة <code dir="ltr">${esc(v.lockedPackage)}</code> ونفس بصمة التوقيع ورقم إصدار أعلى، وإلا يُرفض آلياً.</p>` : ""}
    <label class="drop" id="drop"><input type="file" id="fi" accept="${isBook ? "application/pdf,.pdf,audio/mpeg,.mp3" : ".apk,application/vnd.android.package-archive"}" hidden>
      <b>اضغط لاختيار الملف</b><span class="muted small">يُرفع على أجزاء ويُستأنف لو انقطع الاتصال. ${isBook ? "حتى 200 م.ب" : "حتى 500 م.ب"}. تُستخرج البيانات تلقائياً بعد الإرسال.</span></label>
    <div id="up" hidden><p id="upt"></p><div class="bar"><i id="upb"></i></div></div>
    ${!isBook ? '<p class="muted small">لا نقبل روابط APK خارجية. نسخ debuggable أو الموقّعة بشهادة التطوير تُرفض آلياً.</p>' : '<p class="muted small">PDF نظيف: بلا JavaScript أو إجراءات تلقائية أو ملفات مضمّنة.</p>'}
    <p><a class="btn" href="#/edit/${v.id}/details">التالي: البيانات ←</a></p>`;
  $("#fi").addEventListener("change", (e) => chunked(e.target.files[0], v));
}

async function chunked(file, v) {
  if (!file) return;
  $("#drop").hidden = true; $("#up").hidden = false;
  const t = $("#upt"), b = $("#upb");
  const key = `up:${v.id}:${file.name}:${file.size}:${file.lastModified}`;
  try {
    let sid = localStorage.getItem(key), have = [], total, partSize = 10 * 1024 * 1024;
    if (sid) { try { const s = await api(`/api/publisher/uploads/${sid}`); have = s.have; total = s.total; if (s.done) sid = null; } catch { sid = null; } }
    if (!sid) { const s = await api(`/api/publisher/versions/${v.id}/upload`, { method: "POST", body: { fileName: file.name, size: file.size } }); sid = s.uploadId; total = s.parts; partSize = s.partSize; localStorage.setItem(key, sid); }
    for (let n = 1; n <= total; n++) {
      if (have.includes(n)) continue;
      const blob = file.slice((n - 1) * partSize, Math.min(n * partSize, file.size));
      for (let attempt = 1; ; attempt++) {
        try { await api(`/api/publisher/uploads/${sid}/${n}`, { method: "PUT", raw: blob, headers: { "content-type": "application/octet-stream" } }); break; }
        catch (e) { if (attempt >= 4 || (e.status && e.status < 500 && e.status !== 429)) throw e; t.textContent = `انقطع الاتصال، إعادة المحاولة ${ar(attempt)}…`; await new Promise((r) => setTimeout(r, 1500 * attempt)); }
      }
      have.push(n);
      b.style.width = `${Math.round((have.length / total) * 100)}%`;
      t.textContent = `رفع ${file.name}: ${ar(have.length)} / ${ar(total)} جزء`;
    }
    await api(`/api/publisher/uploads/${sid}/complete`, { method: "POST", body: {} });
    localStorage.removeItem(key);
    toast("اكتمل رفع الملف إلى منطقة الحجر الآمن", "ok");
    location.hash = `#/edit/${v.id}/details`;
  } catch (e) { fail(e); t.textContent = "توقف الرفع. اختر الملف نفسه مجدداً لاستئنافه من حيث توقف."; $("#drop").hidden = false; }
}

function detailsPane(pane, v, isBook, save) {
  const m = v.meta, d = m.disclosures || {}, bk = m.book || {};
  const cat = cats.filter((c) => c.type === v.type);
  pane.innerHTML = `<form class="form" id="f" style="max-width:720px"><h2>البيانات</h2>
    <label>الاسم<input name="title" required minlength="2" maxlength="120" value="${esc(m.title || "")}"></label>
    <label>الفئة<select name="category">${cat.map((c) => `<option value="${c.slug}"${c.slug === m.category ? " selected" : ""}>${esc(c.name_ar)}</option>`).join("")}</select></label>
    <label>وصف مختصر <small>سطر واحد يظهر تحت الاسم</small><input name="summary" maxlength="160" value="${esc(m.summary || "")}"></label>
    <label>الوصف الكامل والميزات <small>10–10,000 حرف. صف ما يفعله فعلاً؛ الوصف المضلل سبب رفض</small><textarea name="description" rows="8" maxlength="10000">${esc(m.description || "")}</textarea></label>
    <label>السعر بالجنيه <small>0 = مجاني${ov.publisher?.level >= 3 ? "" : " — البيع يتطلب المستوى 3"}</small><input name="price" type="number" min="0" step="50" value="${m.price || 0}" inputmode="numeric"></label>
    <div class="calc" id="calc"></div>
    <label>التصنيف العمري<select name="age">${["4+", "9+", "13+", "18+"].map((a) => `<option${a === (m.age || "4+") ? " selected" : ""}>${a}</option>`).join("")}</select></label>
    ${isBook ? `<h3>بيانات الكتاب</h3><label>المؤلف<input name="b_author" required value="${esc(bk.author || "")}"></label><label>دار النشر<input name="b_publisher" value="${esc(bk.publisher || "")}"></label>
      <label>سنة النشر<input name="b_year" maxlength="4" inputmode="numeric" value="${esc(bk.year || "")}"></label><label>عدد الصفحات<input name="b_pages" type="number" min="1" value="${esc(bk.pages || "")}"></label>
      <label>ISBN (إن وُجد)<input name="b_isbn" dir="ltr" value="${esc(bk.isbn || "")}"></label><label>اللغة<input name="b_language" value="${esc(bk.language || "العربية")}"></label>
      <label>الطبعة<input name="b_edition" value="${esc(bk.edition || "")}"></label><label>مصدر النص (للكتب الدينية والتراثية)<input name="b_source" value="${esc(bk.source || "")}"></label>`
      : `<h3>إفصاحات إلزامية</h3>${[["ads", "يحتوي إعلانات"], ["iap", "مشتريات داخل التطبيق"], ["internet", "يحتاج إنترنت"], ["account", "يتطلب حساباً خارجياً"]].map(([k, t]) => `<label class="check"><input type="checkbox" name="d_${k}" ${d[k] ? "checked" : ""}><span>${t}</span></label>`).join("")}
      <label>ما البيانات التي يجمعها التطبيق؟<input name="d_data" maxlength="500" value="${esc(d.data || "")}" placeholder="مثال: لا يجمع أي بيانات"></label>`}
    <label>ملاحظات الإصدار <small>اختياري، حتى 1,500 حرف — تظهر في «ما الجديد»</small><textarea name="releaseNotes" maxlength="1500" rows="3">${esc(v.releaseNotes || "")}</textarea></label>
    <button class="btn primary">حفظ والتالي ←</button></form>`;
  const calc = () => { const p = Number($("[name=price]").value) || 0; $("#calc").innerHTML = p > 0 ? `سعرك <b>${sdg(p)}</b> ← يصلك <b>${sdg(Math.round(p * (1 - ov.commission / 100)))}</b> بعد عمولة ${ar(ov.commission)}٪، ويصبح قابلاً للسحب بعد ${ar(ov.holdDays)} يوماً.` : "مجاني: بلا أي رسوم عليك."; };
  $("[name=price]").addEventListener("input", calc); calc();
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const meta = { title: f.title, category: f.category, summary: f.summary, description: f.description, price: Number(f.price) || 0, age: f.age };
    if (isBook) meta.book = { author: f.b_author, publisher: f.b_publisher, year: f.b_year, pages: f.b_pages ? Number(f.b_pages) : null, isbn: f.b_isbn, language: f.b_language, edition: f.b_edition, source: f.b_source };
    else meta.disclosures = { ads: !!e.target.d_ads.checked, iap: !!e.target.d_iap.checked, internet: !!e.target.d_internet.checked, account: !!e.target.d_account.checked, data: f.d_data };
    try { await save({ meta, releaseNotes: f.releaseNotes }); toast("حُفظ", "ok"); location.hash = `#/edit/${v.id}/media`; } catch (er) { fail(er); }
  });
}

function mediaPane(pane, v, isBook, save) {
  const m = v.meta;
  let icon = m.icon, shots = [...(m.shots || [])], urls = Object.fromEntries((m.shots || []).map((k, i) => [k, m.shotUrls[i]]));
  let iconUrl = m.iconUrl;
  const draw = () => {
    pane.innerHTML = `<h2>الوسائط</h2>
      <h3>${isBook ? "الغلاف" : "الأيقونة"} <small class="muted">${isBook ? "عمودي 3:4" : "مربعة 512×512"}</small></h3>
      <div style="display:flex;gap:12px;align-items:center">${iconUrl ? `<img class="icon-prev" src="${esc(iconUrl)}" alt="" style="${isBook ? "width:84px;height:112px;border-radius:8px" : ""}">` : '<span class="icon-prev"></span>'}<input type="file" id="ic" accept="image/png,image/jpeg,image/webp"></div>
      ${isBook ? "" : `<h3 style="margin-top:18px">لقطات الشاشة <small class="muted">حقيقية من التطبيق، 2–8 صور عمودية</small></h3>
      <div class="thumbs">${shots.map((k, i) => `<figure><img src="${esc(urls[k])}" alt="لقطة ${i + 1}"><button data-del="${i}" aria-label="حذف">×</button></figure>`).join("")}</div>
      ${shots.length < 8 ? '<input type="file" id="sh" accept="image/png,image/jpeg,image/webp" multiple style="margin-top:8px">' : ""}`}
      <label style="margin-top:16px">رابط فيديو يوتيوب (اختياري)<input id="yt" dir="ltr" value="${m.video ? `https://youtu.be/${esc(m.video)}` : ""}" placeholder="https://youtu.be/..."></label>
      <p style="margin-top:14px"><button class="btn primary" id="sv">حفظ والتالي ←</button></p>`;
    $("#ic").addEventListener("change", async (e) => { try { const d = await uploadSmall(await shrinkImage(e.target.files[0], isBook ? 1200 : 512), "media"); icon = d.key; iconUrl = d.url; draw(); } catch (er) { fail(er); } });
    $("#sh")?.addEventListener("change", async (e) => {
      for (const f of [...e.target.files].slice(0, 8 - shots.length)) { try { const d = await uploadSmall(await shrinkImage(f, 1600), "media"); shots.push(d.key); urls[d.key] = d.url; } catch (er) { fail(er); } }
      draw();
    });
    $$("[data-del]").forEach((b) => b.addEventListener("click", () => { shots.splice(Number(b.dataset.del), 1); draw(); }));
    $("#sv").addEventListener("click", async () => { try { await save({ meta: { icon, shots, video: $("#yt").value.trim() || null } }); toast("حُفظ", "ok"); location.hash = `#/edit/${v.id}/own`; } catch (er) { fail(er); } });
  };
  draw();
}

function ownPane(pane, v, isBook, save) {
  const o = v.ownership || {};
  pane.innerHTML = `<form class="form" id="f" style="max-width:720px"><h2>إثبات الملكية</h2>
    <p class="muted">التوثيق يثبت «من أنت»، وإثبات الملكية يثبت «أن هذا العمل لك». ${isBook ? "" : "قدّم دليلاً واحداً على الأقل."}</p>
    ${isBook ? `<label>نوع حقك<select name="rights" required>${[["", "اختر"], ["author", "أنا المؤلف"], ["contract", "عقد نشر مع المؤلف"], ["translation", "حق ترجمة/تحقيق"], ["public_domain", "ملك عام (انتهت حقوقه)"], ["licensed", "ترخيص توزيع"]].map(([k, t]) => `<option value="${k}"${o.rights === k ? " selected" : ""}>${t}</option>`).join("")}</select></label>`
      : `<label>رابط Google Play بنفس اسم الحزمة<input name="playUrl" dir="ltr" value="${esc(o.playUrl || "")}" placeholder="https://play.google.com/store/apps/details?id=..."></label>
      <label>مستودع الكود (GitHub/GitLab)<input name="repoUrl" dir="ltr" value="${esc(o.repoUrl || "")}"></label>
      <label>الموقع الرسمي الذي يذكر التطبيق<input name="siteUrl" dir="ltr" value="${esc(o.siteUrl || "")}"></label>
      <label>تراخيص الأصول المستخدمة (صور، أصوات، Unity Assets...)<textarea name="assets" rows="2">${esc(o.assets || "")}</textarea></label>`}
    <label>اشرح ملكيتك <small>${isBook ? "20 حرفاً على الأقل" : "إلزامي إن لم تضع رابطاً (30 حرفاً على الأقل)"}</small><textarea name="note" rows="4">${esc(o.note || "")}</textarea></label>
    <label>مستندات داعمة (اختياري، صور حتى 5) <small>عقد، لقطة من لوحة Google Play، ...</small><input type="file" id="pf" accept="image/*" multiple></label>
    <section class="note"><b>الإقرار القانوني</b><p class="small" style="margin:6px 0">أقرّ بمسؤوليتي الكاملة، وأنني أملك أو أرخّص كل الحقوق اللازمة للتوزيع والبيع على سوق بشرى، وأن المحتوى لا ينتهك حقوق غيري ولا يحتوي برمجيات ضارة، وأقبل الإزالة الفورية وحجز الأرباح عند ثبوت الانتهاك، وأتحمل التعويض عن أي مطالبة تنشأ من عملي. يُحفظ هذا الإقرار مع بصمة الملف والتوقيت.</p>
    <label class="check"><input type="checkbox" name="declare" required><span>أقرّ وأوافق</span></label></section>
    <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" name="act" value="save">حفظ فقط</button><button class="btn primary big" name="act" value="submit">إرسال للمراجعة</button></div></form>`;
  let proofKeys = o.proofKeys || [];
  $("#pf").addEventListener("change", async (e) => { for (const f of [...e.target.files].slice(0, 5)) { try { proofKeys.push((await uploadSmall(await shrinkImage(f, 2000), "kyc")).key); } catch (er) { fail(er); } } proofKeys = proofKeys.slice(-5); toast(`أُرفق ${ar(proofKeys.length)} مستند`); });
  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const submit = e.submitter && e.submitter.value === "submit";
    try {
      await save({ ownership: { playUrl: f.playUrl, repoUrl: f.repoUrl, siteUrl: f.siteUrl, rights: f.rights, note: f.note, assets: f.assets, proofKeys } });
      if (!submit) return toast("حُفظ", "ok");
      await api(`/api/publisher/versions/${v.id}/submit`, { method: "POST", body: { declare: e.target.declare.checked } });
      toast("أُرسل! يبدأ الفحص الآلي الآن وسيصلك إشعار بكل مرحلة", "ok");
      location.hash = `#/releases/${v.id}`;
    } catch (er) {
      if (er.data && er.data.missing) await dialog({ title: "أكمل قبل الإرسال", html: `<ul>${er.data.missing.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`, ok: "حسناً", cancel: "" });
      else fail(er);
    }
  });
}

async function earnings() {
  const p = ov.publisher;
  if (!p) { view.innerHTML = '<p style="margin-top:18px">أنشئ <a href="#/store">ملف المتجر</a> أولاً.</p>'; return; }
  const e = await api("/api/publisher/earnings");
  const KIND = { sale: "بيع", commission: "عمولة المنصة", refund: "استرداد", refund_commission: "إرجاع عمولة", payout: "سحب", payout_reversal: "إلغاء سحب", adjust: "تسوية" };
  const PST = { requested: ["info", "قيد المراجعة"], approved_once: ["info", "موافقة أولى"], approved: ["warn", "معتمد — قيد التحويل"], paid: ["ok", "حُوّل"], rejected: ["bad", "مرفوض"] };
  view.innerHTML = `<h1 style="margin-top:18px">الإيرادات والسحب</h1>
    <div class="kpis"><div class="kpi"><small>قابل للسحب</small><b>${sdg(e.available)}</b></div><div class="kpi"><small>معلّق (مدة الحماية)</small><b>${sdg(e.pending)}</b></div><div class="kpi"><small>قيد السحب</small><b>${sdg(e.inPayout)}</b></div></div>
    ${e.level < 3 ? '<p class="note">السحب يتطلب <a href="#/verify">توثيق وسيلة الاستلام</a>.</p>' : `<section class="box"><h2>طلب سحب</h2><p class="muted small">إلى: ${esc(e.payout?.holder || "")} • ${esc(e.payout?.account || "")}. أقل مبلغ ${sdg(e.minPayout)}.${e.coolingUntil ? ` <b>السحب مجمّد حتى ${date(e.coolingUntil, true)} بعد تغيير وسيلة الاستلام.</b>` : ""}</p>
      <form class="form" id="po" style="grid-template-columns:1fr 1fr auto;display:grid;max-width:none;align-items:end"><label>المبلغ<input name="amount" type="number" min="${e.minPayout}" max="${e.available}" required inputmode="numeric"></label><label>رمز التحقق بخطوتين<input name="code" inputmode="numeric" maxlength="6" required dir="ltr" autocomplete="one-time-code"></label><button class="btn primary" ${e.available < e.minPayout || e.coolingUntil ? "disabled" : ""}>طلب سحب</button></form></section>`}
    ${e.payouts.length ? `<section class="box"><h2>طلبات السحب</h2><table class="t"><thead><tr><th>التاريخ</th><th>المبلغ</th><th>الحالة</th><th>المرجع</th></tr></thead><tbody>${e.payouts.map((x) => `<tr><td>${date(x.created_at)}</td><td>${sdg(x.amount)}</td><td><span class="pill ${PST[x.status][0]}">${PST[x.status][1]}</span></td><td>${esc(x.paid_ref || x.reason || "")}</td></tr>`).join("")}</tbody></table></section>` : ""}
    ${e.monthly.length ? `<section class="box"><h2>المبيعات الشهرية</h2><table class="t"><thead><tr><th>الشهر</th><th>عدد</th><th>الإجمالي</th><th>الصافي</th></tr></thead><tbody>${e.monthly.map((x) => `<tr><td>${esc(x.m)}</td><td>${ar(x.n)}</td><td>${sdg(x.gross)}</td><td>${sdg(x.net)}</td></tr>`).join("")}</tbody></table></section>` : ""}
    <section class="box"><h2>كشف الحساب</h2>${e.ledger.length ? `<div style="overflow-x:auto"><table class="t"><thead><tr><th>التاريخ</th><th>البند</th><th>المرجع</th><th>المبلغ</th><th>متاح من</th></tr></thead><tbody>${e.ledger.map((l) => `<tr><td>${date(l.created_at)}</td><td>${KIND[l.kind] || l.kind}</td><td>${esc(l.number || l.note || "")}</td><td class="amt ${l.amount >= 0 ? "pos" : "neg"}" dir="ltr">${l.amount >= 0 ? "+" : ""}${ar(l.amount)}</td><td>${date(l.available_at)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="muted">لا حركات بعد.</p>'}</section>
    ${e.level >= 3 ? `<section class="box"><h2>السحب التلقائي الشهري</h2><p class="muted small">في أول كل شهر ننشئ لك طلب سحب بكامل الرصيد القابل للسحب (إن تجاوز ${sdg(e.minPayout)})، ويحوّله فريق المالية بعد المراجعة.</p>
      <label class="check"><input type="checkbox" id="ap"${p.auto_payout ? " checked" : ""}><span>تفعيل السحب التلقائي الشهري</span></label></section>` : ""}
    <section class="box"><h2>الكشوف الشهرية</h2><p class="muted small">كشف لكل شهر يمكنك طباعته أو حفظه PDF.</p><div class="chips">${[0, 1, 2, 3, 4, 5].map((k) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k); const m = d.toISOString().slice(0, 7); return `<a class="chip" href="/publisher/statement?month=${m}" target="_blank">${m}</a>`; }).join("")}</div></section>
    <section class="box"><h2>إشعارات فورية</h2><p class="muted">اعرف فور قبول عملك أو كل عملية بيع.</p><button class="btn" id="pu">تفعيل إشعارات الهاتف</button></section>`;
  $("#ap")?.addEventListener("change", async (ev) => { try { await api("/api/publisher/auto-payout", { method: "POST", body: { on: ev.target.checked } }); toast(ev.target.checked ? "فُعّل السحب التلقائي الشهري" : "أُوقف السحب التلقائي", "ok"); } catch (er) { fail(er); ev.target.checked = !ev.target.checked; } });
  $("#po")?.addEventListener("submit", async (ev) => { ev.preventDefault(); try { await api("/api/publisher/payouts", { method: "POST", body: { amount: Number(ev.target.amount.value), code: ev.target.code.value } }); toast("أُرسل طلب السحب", "ok"); route(); } catch (er) { fail(er); } });
  $("#pu").addEventListener("click", async () => { try { await enablePush({}); await api("/api/push/test", { method: "POST", body: {} }); toast("فُعّلت الإشعارات", "ok"); } catch (er) { fail(er); } });
}

boot();

// ------------------------------------------------------------ reviews & replies
async function reviewsView() {
  const d = await api("/api/publisher/reviews");
  view.innerHTML = `<h1 style="margin-top:18px">التقييمات والردود</h1><p class="muted">ردّك يظهر للجميع تحت التقييم ويصل لصاحبه إشعاراً. كن مهذباً ومحدداً؛ الروابط غير مسموحة.</p>
    ${d.reviews.length ? `<div class="list rv-list">${d.reviews.map((r) => `<div class="li rvi" style="display:block"><header style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><b>${esc(r.name)}</b><span class="stars">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span><small class="muted">${esc(r.title)} • ${date(r.created_at)}${r.helpful ? ` • ${ar(r.helpful)} وجدوه مفيداً` : ""}</small>${r.reply ? '<span class="pill ok">تم الرد</span>' : '<span class="pill warn">بلا رد</span>'}</header>
      ${r.body ? `<p>${esc(r.body)}</p>` : ""}<form data-reply="${esc(r.id)}" class="form" style="max-width:none"><textarea name="body" rows="2" maxlength="1000" placeholder="اكتب ردك…">${esc(r.reply || "")}</textarea><button class="btn sm">${r.reply ? "تحديث الرد" : "نشر الرد"}</button></form></div>`).join("")}</div>` : '<div class="empty"><p>لا تقييمات على أعمالك بعد.</p></div>'}`;
  $$("[data-reply]").forEach((fm) => fm.addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await api(`/api/publisher/reviews/${fm.dataset.reply}/reply`, { method: "POST", body: { body: fm.body.value.trim() } }); toast("نُشر الرد", "ok"); reviewsView(); } catch (er) { fail(er); }
  }));
}

// ------------------------------------------------------------ coupons & bundles
async function offersView() {
  const p = ov.publisher;
  const [cp, bd] = await Promise.all([api("/api/publisher/coupons"), api("/api/publisher/bundles")]);
  const paid = ov.items.filter((i) => i.price > 0 && i.status === "published");
  const live = ov.items.filter((i) => i.status === "published");
  const KIND = { percent: (v) => `${ar(v)}٪`, amount: (v) => sdg(v), free: () => "مجاني" };
  view.innerHTML = `<h1 style="margin-top:18px">العروض</h1>
    ${!p || p.level < 3 ? '<p class="note">أكواد الخصم والحزم للبائعين بعد <a href="#/verify">توثيق وسيلة استلام الأرباح</a>.</p>' : ""}
    <section class="box"><header class="ph"><h2 style="margin:0">أكواد الخصم</h2><button class="btn primary sm" id="nc"${!p || p.level < 3 ? " disabled" : ""}>+ كود جديد</button></header>
      <p class="muted small">وزّعها على متابعيك أو في حملاتك. الخصم من سعرك أنت، والعمولة تُحسب على المبلغ بعد الخصم. كود «مجاني» يمنح العمل فوراً (مناسب للمراجعين والجوائز).</p>
      ${cp.coupons.length ? `<div class="list">${cp.coupons.map((c) => `<div class="li"><span class="code" dir="ltr">${esc(c.code)}</span><span><b>${KIND[c.kind](c.value)}</b><small>${c.title ? esc(c.title) : "كل أعمالي المدفوعة"} • ${ar(c.used)}/${ar(c.max_uses)} استخدام • حتى ${date(c.expires_at)}</small></span><span>${c.active ? `<button class="btn sm ghost" data-off="${esc(c.code)}">إيقاف الكود</button>` : '<span class="pill mute">موقوف</span>'}</span></div>`).join("")}</div>` : '<p class="muted">لا أكواد بعد.</p>'}</section>
    <section class="box"><header class="ph"><h2 style="margin:0">الحزم</h2><button class="btn primary sm" id="nb"${!p || p.level < 3 || live.length < 2 ? " disabled" : ""}>+ حزمة جديدة</button></header>
      <p class="muted small">اجمع عملين أو أكثر بسعر أقل من مجموعها. المشتري يحصل على كل الأعمال في مكتبته.</p>
      ${bd.bundles.length ? `<div class="list">${bd.bundles.map((b) => `<div class="li"><span class="phs"></span><span><b><a href="/bundle/${esc(b.slug)}" target="_blank">${esc(b.title)}</a></b><small>${ar(b.n)} أعمال • ${sdg(b.price)} بدل ${sdg(b.worth || 0)}</small></span><span><button class="btn sm ghost" data-bst="${esc(b.id)}" data-on="${b.status === "active" ? 0 : 1}">${b.status === "active" ? "إخفاء" : "إظهار"}</button></span></div>`).join("")}</div>` : '<p class="muted">لا حزم بعد.</p>'}</section>`;
  $("#nc")?.addEventListener("click", async () => {
    const v = await dialog({ title: "كود خصم جديد", fields: [
      { name: "code", label: "الكود (إنجليزي وأرقام)", required: true, min: 4, max: 24, dir: "ltr", placeholder: "EID2027" },
      { name: "kind", label: "النوع", type: "select", options: [["percent", "نسبة مئوية"], ["amount", "مبلغ ثابت"], ["free", "مجاني بالكامل"]], required: true },
      { name: "value", label: "القيمة (نسبة أو مبلغ — تُتجاهل في المجاني)", type: "number", inputmode: "numeric", value: 20 },
      { name: "itemId", label: "ينطبق على", type: "select", options: [["", "كل أعمالي المدفوعة"], ...paid.map((i) => [i.id, i.title])] },
      { name: "maxUses", label: "أقصى عدد استخدامات", type: "number", value: 100 },
      { name: "days", label: "صالح لعدد أيام", type: "number", value: 30 }], ok: "إنشاء" });
    if (!v) return;
    try { await api("/api/publisher/coupons", { method: "POST", body: { ...v, value: Number(v.value || 0), maxUses: Number(v.maxUses), days: Number(v.days) } }); toast("أُنشئ الكود", "ok"); offersView(); } catch (er) { fail(er); }
  });
  $$("[data-off]").forEach((b) => b.addEventListener("click", async () => { try { await api(`/api/publisher/coupons/${b.dataset.off}/disable`, { method: "POST", body: {} }); offersView(); } catch (er) { fail(er); } }));
  $("#nb")?.addEventListener("click", async () => {
    const v = await dialog({ title: "حزمة جديدة", html: `<fieldset class="picks"><legend>اختر الأعمال (2 فأكثر)</legend>${live.map((i) => `<label class="check"><input type="checkbox" name="it_${esc(i.id)}"><span>${esc(i.title)} — ${money(i.price)}</span></label>`).join("")}</fieldset>`,
      fields: [{ name: "title", label: "عنوان الحزمة", required: true, min: 3 }, { name: "price", label: "سعر الحزمة (ج.س)", type: "number", required: true }, { name: "description", label: "وصف قصير", type: "textarea", rows: 2 }], ok: "إنشاء الحزمة" });
    if (!v) return;
    const items = Object.keys(v).filter((k) => k.startsWith("it_") && v[k]).map((k) => k.slice(3));
    try { await api("/api/publisher/bundles", { method: "POST", body: { title: v.title, price: Number(v.price), description: v.description, items } }); toast("أُنشئت الحزمة", "ok"); offersView(); } catch (er) { fail(er); }
  });
  $$("[data-bst]").forEach((b) => b.addEventListener("click", async () => { try { await api(`/api/publisher/bundles/${b.dataset.bst}/status`, { method: "POST", body: { active: b.dataset.on === "1" } }); offersView(); } catch (er) { fail(er); } }));
}

// ------------------------------------------------------------ sponsored placements
async function promoteView() {
  const d = await api("/api/publisher/promotions");
  const live = ov.items.filter((i) => i.status === "published");
  const ST = { requested: ["warn", "بانتظار تأكيد الدفع"], approved: ["ok", "معتمد"], rejected: ["bad", "مرفوض"], ended: ["mute", "منتهٍ"] };
  view.innerHTML = `<h1 style="margin-top:18px">الترويج المموّل</h1>
    <p class="muted">إعلانك يظهر بعلامة «إعلان» واضحة، ولا يتجاوز الفحص: العمل يجب أن يكون منشوراً ومفحوصاً. الدفع مقدماً بتحويل بنكك لحساب المنصة.</p>
    <div class="kpis"><div class="kpi"><small>شريط الرئيسية</small><b>${sdg(d.prices.banner)}</b><small>لليوم</small></div><div class="kpi"><small>أعلى نتائج البحث</small><b>${sdg(d.prices.search)}</b><small>لليوم</small></div></div>
    <p><button class="btn primary" id="np"${live.length ? "" : " disabled"}>+ طلب إعلان</button></p>
    ${d.promotions.length ? `<div class="list">${d.promotions.map((x) => `<div class="li"><span class="phs"></span><span><b>${esc(x.title)}</b><small>${x.slot === "banner" ? "شريط الرئيسية" : "نتائج البحث"} • ${ar(x.days)} يوماً • ${sdg(x.price)}${x.starts_at ? ` • ${date(x.starts_at)} ← ${date(x.ends_at)}` : ""} • ${ar(x.impressions)} ظهور • ${ar(x.clicks)} نقرة${x.impressions ? ` (${ar(Math.round((x.clicks / x.impressions) * 1000) / 10)}٪)` : ""}${x.reason ? ` • ${esc(x.reason)}` : ""}</small></span><span class="pill ${ST[x.status][0]}">${ST[x.status][1]}</span></div>`).join("")}</div>` : '<p class="muted">لا طلبات بعد.</p>'}`;
  $("#np")?.addEventListener("click", async () => {
    const bank = d.bank || {};
    const v = await dialog({ title: "طلب إعلان مموّل", html: `<p class="muted small">حوّل المبلغ إلى: <b>${esc(bank.name || "بنكك")}</b> — ${esc(bank.holder || "")} — <span dir="ltr">${esc(bank.account || "")}</span>، ثم اكتب رقم العملية.</p>`, fields: [
      { name: "itemId", label: "العمل", type: "select", options: live.map((i) => [i.id, i.title]), required: true },
      { name: "slot", label: "المكان", type: "select", options: [["banner", `شريط الرئيسية — ${sdg(d.prices.banner)}/يوم`], ["search", `أعلى نتائج البحث — ${sdg(d.prices.search)}/يوم`]], required: true },
      { name: "days", label: "عدد الأيام (1–60)", type: "number", value: 7, required: true },
      { name: "paymentRef", label: "رقم عملية التحويل", dir: "ltr", max: 40 }], ok: "إرسال الطلب" });
    if (!v) return;
    try { const r = await api("/api/publisher/promotions", { method: "POST", body: { ...v, days: Number(v.days) } }); toast(`أُرسل الطلب — المبلغ ${sdg(r.price)}`, "ok"); promoteView(); } catch (er) { fail(er); }
  });
}

// ------------------------------------------------------------ analytics
const CC = { SD: "السودان", SA: "السعودية", AE: "الإمارات", EG: "مصر", QA: "قطر", KW: "الكويت", OM: "عُمان", BH: "البحرين", US: "أمريكا", GB: "بريطانيا", XX: "غير معروف" };
function spark(series, key, color) {
  const w = 320, h = 70, max = Math.max(1, ...series.map((x) => x[key]));
  const pts = series.map((x, i) => `${(i / Math.max(1, series.length - 1)) * w},${h - (x[key] / max) * (h - 6) - 3}`).join(" ");
  return `<svg class="spk" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${key}" style="direction:ltr"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><polygon points="0,${h} ${pts} ${w},${h}" fill="${color}" opacity=".12"/></svg>`;
}
async function statsView(days) {
  view.innerHTML = '<div class="skel" aria-busy="true">' + '<div class="sk"><i></i><span><b></b><em></em></span></div>'.repeat(4) + "</div>";
  const d = await api(`/api/publisher/stats?days=${days}`);
  if (!d.items.length) { view.innerHTML = '<h1 style="margin-top:18px">الإحصاءات</h1><div class="empty"><p>تظهر الإحصاءات بعد نشر أول عمل.</p></div>'; return; }
  const t = d.totals, conv = t.views ? Math.min(100, Math.round(((t.downloads + t.sales) / t.views) * 1000) / 10) : 0;
  const cmax = Math.max(1, ...d.countries.map((x) => x.n));
  view.innerHTML = `<header class="ph" style="margin-top:18px"><h1 style="margin:0">الإحصاءات</h1><nav class="seg">${[7, 30, 90].map((k) => `<a href="#/stats?days=${k}"${k === days ? ' aria-current="true"' : ""}>${ar(k)} يوماً</a>`).join("")}</nav></header>
    <div class="kpis"><div class="kpi"><small>مشاهدات الصفحات</small><b>${ar(t.views)}</b>${spark(d.series, "views", "#2f6fe0")}</div><div class="kpi"><small>التنزيلات</small><b>${ar(t.downloads)}</b>${spark(d.series, "downloads", "#16a34a")}</div>
      <div class="kpi"><small>المبيعات</small><b>${ar(t.sales)}</b><small>${sdg(t.net)} صافي</small>${spark(d.series, "sales", "#c8901a")}</div><div class="kpi"><small>التحويل</small><b>${ar(conv)}٪</b><small>من المشاهدة إلى تنزيل أو شراء • ${ar(d.followers)} متابع</small></div></div>
    <section class="box"><h2>حسب العمل</h2><div style="overflow-x:auto"><table class="t"><thead><tr><th>العمل</th><th>مشاهدات</th><th>تنزيلات</th><th>مبيعات</th><th>قوائم أمنيات</th><th>التحويل</th></tr></thead><tbody>${d.items.map((x) => `<tr><td><a href="${esc(x.url)}" target="_blank">${esc(x.title)}</a></td><td>${ar(x.views)}</td><td>${ar(x.downloads)}</td><td>${ar(x.sales)}${x.net ? ` <small class="muted">${sdg(x.net)}</small>` : ""}</td><td>${ar(x.wish)}</td><td>${x.conversion == null ? "—" : `${ar(x.conversion)}٪`}</td></tr>`).join("")}</tbody></table></div></section>
    <section class="box"><h2>من أين يزورونك</h2>${d.countries.length ? `<ul class="bars">${d.countries.map((c) => `<li><span>${esc(CC[c.country] || c.country)}</span><i><b style="width:${Math.round((c.n / cmax) * 100)}%"></b></i><em>${ar(c.n)}</em></li>`).join("")}</ul>` : '<p class="muted">لا بيانات بعد.</p>'}</section>
    ${d.coupons.length || d.promos.length ? `<section class="box"><h2>العروض والإعلانات</h2><ul class="tl">${d.coupons.map((c) => `<li>كود <b dir="ltr">${esc(c.code)}</b>: ${ar(c.used)} من ${ar(c.max_uses)} استخدام</li>`).join("")}${d.promos.map((p) => `<li>إعلان «${esc(p.title)}» (${p.slot === "banner" ? "الشريط" : "البحث"}): ${ar(p.impressions)} ظهور • ${ar(p.clicks)} نقرة${p.impressions ? ` (${ar(Math.round((p.clicks / p.impressions) * 1000) / 10)}٪)` : ""}</li>`).join("")}</ul></section>` : ""}
    <p class="muted small">المشاهدات تُحسب من زيارات صفحات أعمالك (لا تُحتسب زياراتك أنت). الدولة تقريبية من الشبكة، ولا نخزّن عناوين الزوار.</p>`;
}
