// Shared client helpers (storefront, publisher portal, admin app).
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LOC = () => (document.documentElement.lang === "en" ? "en-GB" : "ar-EG");
export const ar = (n) => Number(n || 0).toLocaleString(LOC());
export const money = (n) => (n > 0 ? `${ar(n)} ج.س` : "مجاني");
export const sdg = (n) => `${ar(n)} ج.س`;
export function size(b) { if (!b) return "—"; const mb = b / 1048576; return mb >= 1 ? `${ar(Math.round(mb * 10) / 10)} م.ب` : `${ar(Math.round(b / 1024))} ك.ب`; }
export function date(ms, time = false) { return ms ? new Date(ms).toLocaleString(LOC(), { year: "numeric", month: "short", day: "numeric", ...(time ? { hour: "2-digit", minute: "2-digit" } : {}) }) : "—"; }
export function ago(ms) {
  if (!ms) return "—";
  const s = Math.round((Date.now() - ms) / 1000), f = new Intl.RelativeTimeFormat(LOC() === "en-GB" ? "en" : "ar-EG", { numeric: "auto" });
  if (Math.abs(s) < 60) return f.format(-s, "second");
  if (Math.abs(s) < 3600) return f.format(-Math.round(s / 60), "minute");
  if (Math.abs(s) < 86400) return f.format(-Math.round(s / 3600), "hour");
  return f.format(-Math.round(s / 86400), "day");
}
export function left(ms) {
  const d = ms - Date.now(), a = Math.abs(d), h = Math.floor(a / 3600e3), m = Math.floor((a % 3600e3) / 60e3);
  const t = h >= 24 ? `${ar(Math.floor(h / 24))} يوم ${ar(h % 24)} س` : `${ar(h)} س ${ar(m)} د`;
  return { late: d < 0, text: d < 0 ? `متأخر ${t}` : `باقي ${t}`, ratio: d };
}

export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }
export async function api(path, { method = "GET", body, raw, headers = {}, signal } = {}) {
  const opt = { method, headers: { "x-bushra": "1", ...headers }, credentials: "same-origin", signal };
  if (raw !== undefined) opt.body = raw;
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers["content-type"] = "application/json"; }
  const r = await fetch(path, opt);
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok || data.ok === false) throw new ApiError(data.error || `خطأ ${r.status}`, r.status, data);
  return data;
}

export function toast(msg, kind = "") {
  const box = document.getElementById("toast");
  if (!box) return alert(msg);
  const el = document.createElement("div");
  el.className = `t ${kind}`;
  el.textContent = msg;
  box.replaceChildren(el);
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.remove(), kind === "err" ? 6000 : 3500);
}

// Modal dialog. fields: [{name,label,type,required,options,min,placeholder,value}]
export function dialog({ title, html = "", fields = [], ok = "تأكيد", okClass = "primary", cancel = "إلغاء", wide = false }) {
  return new Promise((resolve) => {
    const d = document.createElement("dialog");
    if (wide) d.style.maxWidth = "min(860px,96vw)";
    d.innerHTML = `<form method="dialog"><div class="dh"><b>${esc(title)}</b><button class="x" value="cancel" aria-label="إغلاق">×</button></div>
      <div class="db">${html}${fields.map(field).join("")}</div>
      <div class="df">${cancel ? `<button class="btn ghost" value="cancel">${esc(cancel)}</button>` : ""}${ok ? `<button class="btn ${okClass}" value="ok">${esc(ok)}</button>` : ""}</div></form>`;
    document.body.append(d);
    const f = d.querySelector("form");
    f.addEventListener("submit", (e) => {
      if (e.submitter && e.submitter.value === "ok" && !f.reportValidity()) { e.preventDefault(); return; }
    });
    d.addEventListener("close", () => {
      const okd = d.returnValue === "ok";
      const vals = Object.fromEntries(new FormData(f));
      for (const el of f.querySelectorAll("input[type=checkbox]")) vals[el.name] = el.checked;
      d.remove();
      resolve(okd ? vals : null);
    });
    d.showModal();
    const first = d.querySelector("input,textarea,select");
    if (first) first.focus();
  });
}
function field(f) {
  const req = f.required ? "required" : "";
  const mn = f.min ? `minlength="${f.min}"` : "";
  if (f.type === "textarea") return `<label>${esc(f.label)}<textarea name="${f.name}" ${req} ${mn} rows="${f.rows || 4}" placeholder="${esc(f.placeholder || "")}">${esc(f.value || "")}</textarea></label>`;
  if (f.type === "select") return `<label>${esc(f.label)}<select name="${f.name}" ${req}>${f.options.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(f.value) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
  if (f.type === "checkbox") return `<label class="check"><input type="checkbox" name="${f.name}" ${req}${f.value ? " checked" : ""}><span>${esc(f.label)}</span></label>`;
  return `<label>${esc(f.label)}${f.hint ? `<small>${esc(f.hint)}</small>` : ""}<input name="${f.name}" type="${f.type || "text"}" ${req} ${mn} ${f.max ? `maxlength="${f.max}"` : ""} ${f.pattern ? `pattern="${f.pattern}"` : ""} inputmode="${f.inputmode || ""}" autocomplete="${f.autocomplete || "off"}" placeholder="${esc(f.placeholder || "")}" value="${esc(f.value ?? "")}" dir="${f.dir || "auto"}"></label>`;
}

export async function uploadSmall(file, purpose) {
  const d = await api(`/api/upload?purpose=${purpose}`, { method: "POST", raw: file, headers: { "content-type": file.type || "application/octet-stream" } });
  return d;
}

// Downscale large photos in the browser before upload (keeps EXIF out too).
export async function shrinkImage(file, max = 1600, quality = 0.86) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await cv.convertToBlob({ type: file.type === "image/png" ? "image/png" : "image/jpeg", quality });
  return new File([blob], file.name, { type: blob.type });
}

// Web Push
export async function pushState() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return { supported: false };
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return { supported: true, permission: Notification.permission, sub };
}
export async function enablePush(prefs) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("متصفحك لا يدعم الإشعارات. استخدم Chrome على أندرويد، أو ثبّت التطبيق على الشاشة الرئيسية في آيفون");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("لم تسمح بالإشعارات. فعّلها من إعدادات المتصفح للموقع");
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api("/api/push/key");
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    const cur = sub.options && sub.options.applicationServerKey ? btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : null;
    if (cur && cur !== key) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) });
  const j = sub.toJSON();
  await api("/api/push/subscribe", { method: "POST", body: { endpoint: j.endpoint, keys: j.keys, prefs } });
  return sub;
}
function urlB64(s) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
export const STAGE_AR = {
  draft: ["mute", "مسودة"], scanning: ["info", "فحص آلي"], auto_rejected: ["bad", "رُفض آلياً"], human_review: ["warn", "مراجعة بشرية"],
  changes_requested: ["warn", "مطلوب تعديل"], approved: ["ok", "منشور"], rejected: ["bad", "مرفوض"], superseded: ["mute", "إصدار سابق"],
};
export const RISK_AR = { green: ["green", "سليم"], yellow: ["yellow", "ملاحظات"], red: ["red", "خطر"] };
export const TYPE_AR = { app: "تطبيق", game: "لعبة", book: "كتاب" };
