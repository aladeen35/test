// Book fingerprint for plagiarism checks: the reviewer's browser extracts the text with
// pdf.js, normalises Arabic, and computes a 128-value MinHash over 5-word shingles.
// The server compares it with every other book (estimated Jaccard similarity).
const P = 0x9e3779b1;
const SEEDS = (() => { let x = 0x2545f491; const a = []; for (let i = 0; i < 256; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; a.push(x >>> 0); } return a; })();

export function normalizeText(s) {
  return String(s || "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
function fnv(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
function mix(h, i) {
  let v = (Math.imul(h ^ SEEDS[i * 2], P) ^ SEEDS[i * 2 + 1]) >>> 0;
  v ^= v >>> 16; v = Math.imul(v, 0x85ebca6b) >>> 0; v ^= v >>> 13; v = Math.imul(v, 0xc2b2ae35) >>> 0; v ^= v >>> 16;
  return v >>> 0;
}
export function minhash(words, k = 5, n = 128) {
  const sig = new Array(n).fill(0xffffffff);
  const seen = new Set();
  for (let i = 0; i + k <= words.length && seen.size < 60000; i++) {
    const h = fnv(words.slice(i, i + k).join(" "));
    if (seen.has(h)) continue;
    seen.add(h);
    for (let j = 0; j < n; j++) { const v = mix(h, j); if (v < sig[j]) sig[j] = v; }
  }
  return sig;
}
export async function bookPrint(url, onProgress) {
  const pdfjs = await import("/vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
  const data = new Uint8Array(await (await fetch(url, { credentials: "same-origin" })).arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const pages = Math.min(doc.numPages, 120);
  const words = [];
  for (let p = 1; p <= pages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    words.push(...normalizeText(tc.items.map((x) => x.str).join(" ")).split(" ").filter((w) => w.length > 1));
    onProgress && onProgress(p / pages);
  }
  if (words.length < 150) return { words: words.length, sig: null };
  return { words: words.length, sig: minhash(words) };
}
