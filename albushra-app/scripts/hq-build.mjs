// Builds the 3D HQ (hq/*.js + three.js) into one minified file, ameer/hq.js,
// which scripts/ameer-bundle.mjs then serves from the Worker. No source maps.
import { build } from "esbuild";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export async function buildHq() {
  await build({
    entryPoints: [join(ROOT, "hq", "main.js")],
    outfile: join(ROOT, "ameer", "hq.js"),
    bundle: true,
    minify: true,
    format: "iife",
    target: ["es2020"],
    legalComments: "inline",
    sourcemap: false,
    logLevel: "warning",
  });
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await buildHq();
