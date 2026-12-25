/* Settings: appearance (theme, text size), language, data (backup, restore, clear) and about. */
import { TEXT_SIZES, theme, setTheme, textSize, setTextSize } from "../prefs.js";
import { mRow, mSection, APP_VERSION, SITE_URL } from "./more.js";
const A = window.APP, I = window.ICONS;
const { esc, $, $$ } = A;
const W = (a, e) => (A.lang === "ar" ? a : e);

const dataKeys = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith("ab:")) out.push(k); } } catch { /* storage off */ } return out; };
const toolKeys = () => dataKeys().filter((k) => k.startsWith("ab:tool:") || k === "ab:progress" || k === "ab:favTerms" || k === "ab:toolFav" || k === "ab:toolRecent");

function backup() {
  const data = {};
  dataKeys().forEach((k) => { try { data[k] = JSON.parse(localStorage.getItem(k)); } catch { data[k] = localStorage.getItem(k); } });
  const file = { app: "quality-tools", version: APP_VERSION, exported: new Date().toISOString(), data };
  A.download(`quality-tools-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(file, null, 2), "application/json");
}
function restore(f) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const d = JSON.parse(fr.result);
      if (!d || d.app !== "quality-tools" || typeof d.data !== "object") throw new Error("bad");
      const keys = Object.keys(d.data).filter((k) => k.startsWith("ab:"));
      if (!keys.length) throw new Error("empty");
      if (!confirm(W(`استعادة ${keys.length} عنصرًا من النسخة الاحتياطية؟ ستُستبدل البيانات الحالية بنفس الأسماء.`, `Restore ${keys.length} items from the backup? Current data with the same names will be replaced.`))) return;
      keys.forEach((k) => localStorage.setItem(k, JSON.stringify(d.data[k])));
      A.toast(W("تمت الاستعادة", "Restored")); A.haptic("success");
      setTimeout(() => location.reload(), 700);
    } catch { A.toast(W("الملف ليس نسخة احتياطية صالحة من التطبيق.", "That file isn't a valid app backup."), "bad"); }
  };
  fr.readAsText(f);
}

A.pages.settings = () => {
  const th = theme(), ts = textSize(), native = !!window.AndroidApp;
  const n = toolKeys().filter((k) => k.startsWith("ab:tool:")).reduce((s, k) => { try { const v = JSON.parse(localStorage.getItem(k)); return s + (Array.isArray(v) ? v.length : 0); } catch { return s; } }, 0);
  const seg = (name, opts, cur) => `<div class="seg" role="group" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" data-${name}="${v}" aria-pressed="${String(v) === String(cur)}">${esc(l)}</button>`).join("")}</div>`;
  return {
    title: W("الإعدادات", "Settings"),
    html: `${A.pageHead(W("الإعدادات", "Settings"), "", null)}
    <section class="sec" style="padding-top:4px"><div class="wrap">
      <section class="m-section"><h2>${esc(W("المظهر", "Appearance"))}</h2><div class="m-rows">
        <div class="m-set"><b>${esc(W("السِّمة", "Theme"))}</b><small>${esc(W("الوضع الفاتح أوضح تحت الإضاءة القوية في المطابخ والمصانع.", "Light mode is easier to read under bright kitchen and factory lights."))}</small>
          ${seg("theme", [["dark", W("داكن", "Dark")], ["light", W("فاتح", "Light")], ["system", W("حسب الجهاز", "System")]], th)}</div>
        <div class="m-set"><b>${esc(W("حجم الخط", "Text size"))}</b><small>${esc(native ? W("يُضاف إلى حجم الخط المختار في إعدادات جوالك.", "Applied on top of your phone's own font size.") : W("في التطبيق على الجوال يتبع حجم الخط إعدادات جوالك.", "In the phone app, text follows your phone's font size."))}</small>
          ${native ? seg("size", TEXT_SIZES.map((x) => [x.v, A.lang === "ar" ? x.ar : x.en]), ts) : ""}
          <p class="m-preview">${esc(W("مثال: سجّل درجة الحرارة المركزية بعد الطهي، وقارنها بالحد الحرج المعتمد في خطة HACCP لمنشأتك.", "Example: record the core temperature after cooking and compare it with the critical limit in your site's HACCP plan."))}</p></div>
      </div></section>
      <section class="m-section"><h2>${esc(W("اللغة", "Language"))}</h2><div class="m-rows"><div class="m-set">${seg("lang", [["ar", "العربية"], ["en", "English"]], A.lang)}</div></div></section>
      ${mSection(W("البيانات والنسخ الاحتياطي", "Data & backup"), [
        mRow("", "download", W("تصدير نسخة احتياطية", "Export a backup"), W(`كل سجلاتك (${n}) وتقدّمك ومفضلتك في ملف واحد`, `All your records (${n}), progress and favourites in one file`), { id: "sBackup", ic: "cat-logs" }),
        `<label class="m-r" style="cursor:pointer"><span class="m-ic cat-calc">${I.plus}</span><span class="m-rt"><b>${esc(W("استعادة من نسخة احتياطية", "Restore from a backup"))}</b><small>${esc(W("انقل بياناتك من جوال آخر", "Move your data from another phone"))}</small></span><input type="file" id="sRestore" accept="application/json,.json" hidden></label>`,
        mRow("", "trash", W("مسح بيانات الأدوات", "Clear tool data"), W("يحذف كل السجلات والتقدّم من هذا الجهاز", "Deletes every record and your progress on this device"), { id: "sClear", cls: "danger" }),
      ].join(""))}
      ${mSection(W("عن التطبيق", "About the app"), [
        mRow("#/privacy", "shield", W("سياسة الخصوصية", "Privacy policy")),
        mRow(SITE_URL, "globe", W("الموقع الإلكتروني", "Website"), "aladeen35.github.io", { ext: true }),
      ].join(""))}
      <p class="m-ver"><img src="assets/ab-logo.svg" alt="" width="46" height="36">${esc(W("أدوات الجودة", "Quality Tools"))} · v${APP_VERSION}<br>${esc(W("بياناتك محفوظة على جهازك فقط.", "Your data stays on your device."))}</p>
    </div></section>`,
    after() {
      const root = $("#app");
      const press = (attr, v) => $$(`[data-${attr}]`, root).forEach((b) => b.setAttribute("aria-pressed", b.dataset[attr] === String(v)));
      $$("[data-theme]", root).forEach((b) => b.addEventListener("click", () => { setTheme(b.dataset.theme); press("theme", b.dataset.theme); A.haptic("light"); }));
      $$("[data-size]", root).forEach((b) => b.addEventListener("click", () => { setTextSize(Number(b.dataset.size)); press("size", b.dataset.size); A.haptic("light"); }));
      $$("[data-lang]", root).forEach((b) => b.addEventListener("click", () => A.haptic("light")));
      $("#sBackup").addEventListener("click", backup);
      $("#sRestore").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) restore(f); e.target.value = ""; });
      $("#sClear").addEventListener("click", () => {
        if (!confirm(W("حذف كل سجلات الأدوات والتقدّم والمفضلة من هذا الجهاز؟ لا يمكن التراجع.", "Delete every tool record, your progress and favourites from this device? This can't be undone."))) return;
        if (!confirm(W("تأكيد أخير: هل صدّرت نسخة احتياطية؟ اضغط موافق للحذف.", "Last check: did you export a backup? Press OK to delete."))) return;
        toolKeys().forEach((k) => localStorage.removeItem(k));
        A.toast(W("حُذفت بيانات الأدوات", "Tool data deleted")); A.route();
      });
    },
  };
};
