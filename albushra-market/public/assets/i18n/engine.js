// Arabic → English translation used by the Worker (server pages) and the
// browser (screens drawn at runtime). The dictionary is keyed by the Arabic
// text itself; numbers inside a text are matched as {n}. Anything not in the
// dictionary (publisher content such as app names) stays as written.
const AR = /[\u0600-\u065F\u066E-\u06FF]/; // Arabic letters (digits are converted separately)
const NUM = /[0-9\u0660-\u0669](?:[0-9\u0660-\u0669\u066B\u066C,.]*[0-9\u0660-\u0669])?/g;
const MONTHS = { "يناير": "Jan", "فبراير": "Feb", "مارس": "Mar", "أبريل": "Apr", "مايو": "May", "يونيو": "Jun", "يوليو": "Jul", "أغسطس": "Aug", "سبتمبر": "Sep", "أكتوبر": "Oct", "نوفمبر": "Nov", "ديسمبر": "Dec" };
export function digits(s) {
  return String(s)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/٬/g, ",").replace(/٫/g, ".").replace(/٪/g, "%").replace(/،/g, ",").replace(/؟/g, "?").replace(/؛/g, ";");
}
export function makeTranslator(dict) {
  const map = new Map(Object.entries(dict));
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const fill = (t, vals) => { let i = 0; return t.replace(/\{n\}/g, () => vals[i++] ?? ""); };
  const viaTemplate = (core) => {
    // 1) numbers as variables
    const nums = [];
    const k1 = core.replace(NUM, (x) => (nums.push(x), "{n}"));
    if (nums.length && map.has(k1)) return fill(map.get(k1), nums);
    // 2) numbers and «quoted» parts as variables, in order of appearance
    if (!core.includes("«")) return undefined;
    const vals = [];
    const k2 = core.replace(/«[^»]*»|[0-9\u0660-\u0669](?:[0-9\u0660-\u0669\u066B\u066C,.]*[0-9\u0660-\u0669])?/g, (x) => (vals.push(x.startsWith("«") ? x.slice(1, -1) : x), x.startsWith("«") ? "«{n}»" : "{n}"));
    return map.has(k2) ? fill(map.get(k2), vals) : undefined;
  };
  // Dates and sentences built from parts: try month names and " • "-joined pieces.
  const pieces = (core) => {
    const edge = core.match(/^([•·:\-—]\s*)?(.*?)(\s*[•·:\-—])?$/);
    if (edge && (edge[1] || edge[3]) && edge[2] && edge[2] !== core) { const mid = tr(edge[2]); if (mid !== edge[2]) return (edge[1] || "") + mid + (edge[3] || ""); }
    const kv = core.match(/^([^:]{1,60}): (.+)$/);
    if (kv) { const a = tr(kv[1]), b = tr(kv[2]); if (a !== kv[1] || b !== kv[2]) return `${a}: ${b}`; }
    if (core.includes(" • ")) {
      const parts = core.split(" • ").map((p) => tr(p));
      if (parts.some((p, i) => p !== core.split(" • ")[i])) return parts.join(" • ");
    }
    let out = core, hit = false;
    for (const [a, e] of Object.entries(MONTHS)) if (out.includes(a)) { out = out.split(a).join(e); hit = true; }
    return hit && !AR.test(digits(out)) ? out : undefined;
  };
  function tr(s) {
    if (s == null) return s;
    s = String(s);
    if (!AR.test(s)) return digits(s);
    const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0];
    const core = norm(s);
    let out = map.get(core);
    if (out === undefined) out = viaTemplate(core);
    if (out === undefined) out = pieces(core);
    if (out === undefined) return s;
    return lead + digits(out) + tail;
  }
  return tr;
}

const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const dec = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENT[m]);
const enc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Server side: translate the text nodes and user-visible attributes of a page.
export function translateHtml(html, tr) {
  const parts = html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<textarea[\s\S]*?<\/textarea>)/i);
  return parts.map((p, i) => {
    if (i % 2) return p.startsWith("<textarea") ? p.replace(/(placeholder)="([^"]*)"/g, (m, a, v) => `${a}="${enc(tr(dec(v)))}"`) : p;
    return p
      .replace(/>([^<]+)</g, (m, t) => (AR.test(t) || /[٠-٩]/.test(t) ? `>${enc(tr(dec(t)))}<` : m))
      .replace(/\s(placeholder|title|aria-label|alt|content|data-title)="([^"]*)"/g, (m, a, v) => (AR.test(v) || /[٠-٩]/.test(v) ? ` ${a}="${enc(tr(dec(v)))}"` : m));
  }).join("").replace(/<html lang="ar" dir="rtl">/, '<html lang="en" dir="ltr">');
}
