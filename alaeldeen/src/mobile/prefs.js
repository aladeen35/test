/* App preferences: theme (dark / light / system) and text size. Applied before the first
   render so the app never flashes the wrong theme. Text size is applied natively through
   Android's WebView text zoom (it follows the phone's own font size by default). */
const KEY = (k) => "ab:" + k;
const read = (k, d) => { try { const v = localStorage.getItem(KEY(k)); return v == null ? d : JSON.parse(v); } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(KEY(k), JSON.stringify(v)); } catch { /* storage off */ } };

export const TEXT_SIZES = [
  { v: 0.9, ar: "صغير", en: "Small" },
  { v: 1, ar: "عادي", en: "Normal" },
  { v: 1.15, ar: "كبير", en: "Large" },
  { v: 1.3, ar: "كبير جدًا", en: "Extra large" },
];

const dark = () => window.matchMedia("(prefers-color-scheme: dark)").matches;
export const theme = () => read("theme", "dark"); // "dark" | "light" | "system"
export const effectiveTheme = () => { const t = theme(); return t === "system" ? (dark() ? "dark" : "light") : t; };
export const textSize = () => read("textSize", 1);

const listeners = new Set();
export const onPrefs = (fn) => listeners.add(fn);

export function applyTheme() {
  const t = effectiveTheme();
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t === "light" ? "#f5f3ee" : "#0f1013";
  listeners.forEach((f) => f({ theme: t }));
}
export function setTheme(t) { write("theme", t); applyTheme(); }
export function setTextSize(v) { write("textSize", v); listeners.forEach((f) => f({ textSize: v })); }

applyTheme();
window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => theme() === "system" && applyTheme());
