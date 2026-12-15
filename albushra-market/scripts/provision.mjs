// CI: make sure the D1 database and R2 bucket exist, then write the real
// database id into wrangler.toml for this run. Additive only; never deletes.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const w = (args) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const DB = "albushra-market-db", BUCKET = "albushra-market-files";
let dbs = JSON.parse(w(["d1", "list", "--json"]));
let db = dbs.find((d) => d.name === DB);
if (!db) { console.log(w(["d1", "create", DB])); dbs = JSON.parse(w(["d1", "list", "--json"])); db = dbs.find((d) => d.name === DB); }
const id = db.uuid || db.id;
if (!id) throw new Error("could not read the D1 database id");
const toml = readFileSync("wrangler.toml", "utf8").replace(/database_id = "[^"]*"/, `database_id = "${id}"`);
writeFileSync("wrangler.toml", toml);
console.log(`D1 ${DB}: ${id}`);
try { console.log(w(["r2", "bucket", "create", BUCKET])); } catch (e) { const msg = String(e.stderr || e.message); if (!/already exists|10004/i.test(msg)) throw e; console.log(`R2 ${BUCKET}: exists`); }
