// Apps whose code lives in another repository but are published with the hub
// under albushra.app/play/<id>/ (their subdomain routes point there).
//
// registry/apps.json: "bundle": { "repo": "owner/name", "ref": "<branch|tag>",
//   "path": "<folder>", "exclude": ["<sub/folder>", ...] }
//
// Each build fetches the folder with a shallow, sparse git clone (only the
// files the game needs, without excluded folders such as source art), so the
// hub always ships the latest version from that branch and the large files
// never enter this repository. Clones live in .bundles/ (git-ignored).

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { rm, mkdir } from "node:fs/promises";
import { join } from "node:path";

export async function fetchBundles(ROOT, apps, { offline = false } = {}) {
  const out = {};
  for (const a of apps) {
    const b = a.bundle;
    if (!b) continue;
    const dir = join(ROOT, ".bundles", a.id);
    const src = join(dir, b.path);
    if (offline) {
      if (existsSync(src)) out[a.id] = { src, exclude: b.exclude || [] };
      else console.warn(`bundle ${a.id}: offline and not fetched yet; /play/${a.id}/ is skipped`);
      continue;
    }
    if (!/^[\w.-]+\/[\w.-]+$/.test(b.repo) || !/^[\w./-]+$/.test(b.ref) || !/^[\w./-]+$/.test(b.path)) throw new Error(`bundle ${a.id}: bad repo/ref/path`);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const git = (...args) => execFileSync("git", args, { stdio: ["ignore", "ignore", "inherit"] });
    git("clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", "--branch", b.ref, `https://github.com/${b.repo}.git`, dir);
    const patterns = [`/${b.path}/`, ...(b.exclude || []).map((e) => `!/${b.path}/${e.replace(/^\/|\/$/g, "")}/`)];
    git("-C", dir, "sparse-checkout", "set", "--no-cone", ...patterns);
    const commit = execFileSync("git", ["-C", dir, "rev-parse", "--short", "HEAD"]).toString().trim();
    console.log(`bundle ${a.id}: ${b.repo}@${b.ref} (${commit})`);
    out[a.id] = { src, exclude: b.exclude || [], commit };
  }
  return out;
}
