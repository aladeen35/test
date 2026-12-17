// Builds public/assets/qr.js (ES module) from the MIT qrcode-generator package.
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync(new URL("../node_modules/qrcode-generator/qrcode.js", import.meta.url), "utf8");
const body = src.slice(0, src.lastIndexOf("(function (factory)"));
writeFileSync(new URL("../public/assets/qr.js", import.meta.url), `// qrcode-generator 1.4.4 — (c) Kazuhiko Arase, MIT license. Wrapped as an ES module.\n${body}\nexport function qrSvg(text) {\n  const q = qrcode(0, "M");\n  q.addData(text);\n  q.make();\n  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });\n}\n`);
console.log("public/assets/qr.js written");

// pdf.js (Apache-2.0) for the in-site book reader; Tesseract.js (Apache-2.0) for receipt OCR in the admin app.
import { mkdirSync, copyFileSync } from "node:fs";
const nm = (p) => new URL(`../node_modules/${p}`, import.meta.url);
const pub = (p) => new URL(`../public/vendor/${p}`, import.meta.url);
mkdirSync(pub("pdfjs/"), { recursive: true });
mkdirSync(pub("tesseract/lang/"), { recursive: true });
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) copyFileSync(nm(`pdfjs-dist/build/${f}`), pub(`pdfjs/${f}`));
copyFileSync(nm("pdfjs-dist/LICENSE"), pub("pdfjs/LICENSE"));
for (const f of ["tesseract.min.js", "worker.min.js"]) copyFileSync(nm(`tesseract.js/dist/${f}`), pub(`tesseract/${f}`));
for (const f of ["tesseract-core-simd-lstm.wasm.js", "tesseract-core-lstm.wasm.js"]) copyFileSync(nm(`tesseract.js-core/${f}`), pub(`tesseract/${f}`));
copyFileSync(nm("tesseract.js/LICENSE.md"), pub("tesseract/LICENSE"));
for (const l of ["ara", "eng"]) copyFileSync(nm(`@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`), pub(`tesseract/lang/${l}.traineddata.gz`));
console.log("public/vendor/pdfjs and public/vendor/tesseract written");
