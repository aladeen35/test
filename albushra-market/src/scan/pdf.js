// PDF safety scan over a stream (never buffers the whole book).
// Flags active content that has no place in a book: JavaScript, auto-run
// actions, launching programs, embedded files, forms that submit data.
const TOKENS = [
  ["/JavaScript", "red", "يحتوي كود JavaScript"],
  ["/JS", "red", "يحتوي كود JavaScript"],
  ["/Launch", "red", "يحاول تشغيل برنامج على الجهاز"],
  ["/EmbeddedFile", "yellow", "يحتوي ملفات مضمّنة داخله"],
  ["/RichMedia", "yellow", "يحتوي وسائط تفاعلية (Flash/RichMedia)"],
  ["/XFA", "yellow", "نموذج XFA تفاعلي"],
  ["/SubmitForm", "yellow", "نموذج يرسل بيانات للخارج"],
  ["/ImportData", "yellow", "يستورد بيانات خارجية"],
  ["/OpenAction", "info", "إجراء تلقائي عند الفتح"],
  ["/AA", "info", "إجراءات تلقائية"],
  ["/Encrypt", "info", "ملف مشفّر/محمي بكلمة مرور"],
  ["/ObjStm", "info", "كائنات مضغوطة (قد تخفي محتوى عن الفحص)"],
];

export async function analyzePdf(stream, size) {
  const reader = stream.getReader();
  const counts = Object.fromEntries(TOKENS.map(([t]) => [t, 0]));
  let pages = 0, uris = 0, first = null, tail = "", version = null, eof = false;
  const hosts = new Set();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    let s = "";
    for (let i = 0; i < value.length; i += 0x8000) s += String.fromCharCode.apply(null, value.subarray(i, i + 0x8000));
    if (first === null) first = s.slice(0, 1024);
    const w = tail + s;
    for (const [t] of TOKENS) {
      const re = new RegExp(t.replace("/", "\\/") + "(?![A-Za-z])", "g");
      counts[t] += (w.match(re) || []).length - (tail.match(re) || []).length;
    }
    pages += (w.match(/\/Type\s*\/Page(?![s\w])/g) || []).length - (tail.match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
    for (const m of s.matchAll(/\/URI\s*\(([^)]{0,200})\)/g)) {
      uris++;
      try { hosts.add(new URL(m[1]).hostname); } catch {}
    }
    tail = w.slice(-64);
    if (/%%EOF\s*$/.test(w.slice(-1024))) eof = true;
  }
  const findings = [];
  if (!first || !first.startsWith("%PDF-")) findings.push({ level: "red", code: "not_pdf", ar: "الملف ليس PDF حقيقياً (التوقيع في أوله غير صحيح)" });
  else version = first.slice(5, 8);
  const seen = new Set();
  for (const [t, level, ar] of TOKENS) {
    if (counts[t] > 0 && !seen.has(ar)) {
      seen.add(ar);
      findings.push({ level, code: t.slice(1).toLowerCase(), ar: `${ar} (${counts[t]})` });
    }
  }
  if (counts["/OpenAction"] && (counts["/JavaScript"] || counts["/JS"] || counts["/Launch"])) findings.push({ level: "red", code: "autorun", ar: "يشغّل كوداً تلقائياً عند فتح الكتاب" });
  if (!eof) findings.push({ level: "yellow", code: "truncated", ar: "نهاية الملف غير سليمة (قد يكون تالفاً أو ناقصاً)" });
  if (pages === 0) findings.push({ level: "info", code: "pages_unknown", ar: "تعذّر عدّ الصفحات آلياً (كائنات مضغوطة) — يتحقق المراجع يدوياً" });
  return { kind: "pdf", version, pages, uris, linkHosts: [...hosts].slice(0, 40), size, findings };
}
