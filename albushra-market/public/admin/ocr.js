// Reads a Bankak receipt image in the browser (Tesseract.js, Arabic + English). The image
// never leaves the admin's device; only the extracted numbers are sent for comparison.
let workerP = null;

function loadScript(src) {
  return new Promise((ok, no) => {
    if (window.Tesseract) return ok();
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => no(new Error("تعذّر تحميل قارئ الإيصالات"));
    document.head.append(s);
  });
}

async function worker(onProgress) {
  if (!workerP) workerP = (async () => {
    await loadScript("/vendor/tesseract/tesseract.min.js");
    return window.Tesseract.createWorker(["ara", "eng"], 1, {
      workerPath: "/vendor/tesseract/worker.min.js", corePath: "/vendor/tesseract/", langPath: "/vendor/tesseract/lang",
      workerBlobURL: false, gzip: true, cacheMethod: "write",
      logger: (m) => onProgress && onProgress(m),
    });
  })().catch((e) => { workerP = null; throw e; });
  return workerP;
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩", FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export const latinDigits = (s) => String(s || "").replace(/[٠-٩]/g, (d) => AR_DIGITS.indexOf(d)).replace(/[۰-۹]/g, (d) => FA_DIGITS.indexOf(d)).replace(/٬/g, ",").replace(/٫/g, ".");

// Pull transaction-reference and amount candidates out of the receipt text.
export function extract(raw) {
  const text = latinDigits(raw);
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const REF_HINT = /(رقم\s*العملي|العملية|المرجع|مرجع|الإشعار|transaction|trx|ref|reference|operation)/i;
  const AMT_HINT = /(المبلغ|مبلغ|amount|sdg|ج\.?\s?س|جنيه|total)/i;
  const refs = [], amounts = [];
  lines.forEach((l, i) => {
    const ctx = `${lines[i - 1] || ""} ${l}`;
    for (const m of l.matchAll(/(?<![\d.,])\d[\d\s-]{5,26}\d(?![\d.,])/g)) {
      const d = m[0].replace(/\D/g, "");
      if (d.length < 6 || d.length > 24) continue;
      if (/^(249|00249|09|01)\d{8,}$/.test(d) && !REF_HINT.test(ctx)) continue; // phone numbers
      refs.push({ v: d, score: (REF_HINT.test(ctx) ? 3 : 0) + (d.length >= 8 ? 1 : 0) });
    }
    if (AMT_HINT.test(ctx)) for (const m of l.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g)) {
      const n = Number(m[0].replace(/,/g, ""));
      if (n >= 1 && n < 1e9 && !(String(Math.round(n)).length >= 7 && !m[0].includes(","))) amounts.push({ v: Math.round(n), score: AMT_HINT.test(l) ? 2 : 1 });
    }
  });
  const uniq = (a) => [...new Map(a.sort((x, y) => y.score - x.score).map((x) => [x.v, x])).values()].map((x) => x.v);
  return { refs: uniq(refs).slice(0, 6), amounts: uniq(amounts).slice(0, 6) };
}

export async function readReceipt(url, onProgress) {
  const blob = await (await fetch(url, { credentials: "same-origin" })).blob();
  const w = await worker(onProgress);
  const { data } = await w.recognize(blob);
  return { text: data.text || "", confidence: data.confidence || 0, ...extract(data.text || "") };
}
