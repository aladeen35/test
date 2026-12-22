// node scripts/try-apk.mjs path/to/app.apk  -> prints the analysis
import { readFileSync } from "node:fs";
import { analyzeApk } from "../src/scan/apk.js";
import { bytesReader } from "../src/scan/zip.js";
const b = new Uint8Array(readFileSync(process.argv[2]));
const r = await analyzeApk(bytesReader(b), b.length);
console.log(JSON.stringify(r, null, 1));
