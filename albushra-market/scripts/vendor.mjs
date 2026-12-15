// Builds public/assets/qr.js (ES module) from the MIT qrcode-generator package.
import { readFileSync, writeFileSync } from "node:fs";
const src = readFileSync(new URL("../node_modules/qrcode-generator/qrcode.js", import.meta.url), "utf8");
const body = src.slice(0, src.lastIndexOf("(function (factory)"));
writeFileSync(new URL("../public/assets/qr.js", import.meta.url), `// qrcode-generator 1.4.4 — (c) Kazuhiko Arase, MIT license. Wrapped as an ES module.\n${body}\nexport function qrSvg(text) {\n  const q = qrcode(0, "M");\n  q.addData(text);\n  q.make();\n  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });\n}\n`);
console.log("public/assets/qr.js written");
