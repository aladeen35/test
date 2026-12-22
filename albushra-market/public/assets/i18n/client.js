// Browser side: translate the page and everything drawn later (dialogs,
// toasts, admin screens) when English is chosen.
import { makeTranslator } from "/assets/i18n/engine.js";
import EN from "/assets/i18n/en.js";
export const lang = document.documentElement.lang === "en" ? "en" : "ar";
const tr = makeTranslator(EN);
export const T = (s) => (lang === "en" ? tr(s) : s);
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
function walk(root) {
  if (root.nodeType === 3) { const v = tr(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; return; }
  if (root.nodeType !== 1 || root.closest?.("[data-no-tr],script,style,textarea")) return;
  for (const a of ATTRS) { const v = root.getAttribute?.(a); if (v) { const t = tr(v); if (t !== v) root.setAttribute(a, t); } }
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n;
  while ((n = tw.nextNode())) {
    if (n.nodeType === 3) { if (n.parentElement?.closest("[data-no-tr],script,style,textarea")) continue; const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
    else for (const a of ATTRS) { const v = n.getAttribute(a); if (v) { const t = tr(v); if (t !== v) n.setAttribute(a, t); } }
  }
}
if (lang === "en") {
  walk(document.body);
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === "characterData") walk(m.target); else m.addedNodes.forEach(walk); if (m.type === "attributes") walk(m.target); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  const _alert = window.alert; window.alert = (m) => _alert(tr(m));
}
export function setLang(l) {
  localStorage.setItem("bm_lang", l);
  document.cookie = `bm_lang=${l}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  location.reload();
}
export function setTheme(t) {
  if (t) { localStorage.setItem("bm_theme", t); document.documentElement.setAttribute("data-theme", t); }
  else { localStorage.removeItem("bm_theme"); document.documentElement.removeAttribute("data-theme"); }
}
