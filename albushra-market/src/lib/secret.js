// Server-side HMAC secret for download links and action tokens. From the
// APP_SECRET secret when set; otherwise generated once and kept in D1.
import { one, run } from "./db.js";
import { token } from "./crypto.js";
let cached = null;
export async function appSecret(env) {
  if (env.APP_SECRET) return env.APP_SECRET;
  if (cached) return cached;
  let row = await one(env, "SELECT value FROM settings WHERE key = 'app_secret'");
  if (!row) {
    await run(env, "INSERT OR IGNORE INTO settings (key, value) VALUES ('app_secret', ?)", token(32));
    row = await one(env, "SELECT value FROM settings WHERE key = 'app_secret'");
  }
  cached = row.value;
  return cached;
}
