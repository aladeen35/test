// Upload validation and R2 key ownership.
import { bad } from "./http.js";

export function sniffImage(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", type: "image/png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { ext: "webp", type: "image/webp" };
  return null;
}
export function sniffVideo(b) {
  const s = String.fromCharCode(...b.subarray(4, 8));
  return s === "ftyp" ? { ext: "mp4", type: "video/mp4" } : null;
}
// Keys a user may reference: only the ones they uploaded themselves.
export function ownKey(key, userId, prefix) {
  const k = String(key || "");
  if (!k.startsWith(`${prefix}/${userId}/`) || k.includes("..")) throw bad("ملف غير صالح");
  return k;
}
export const mediaUrl = (key) => (key ? `/m/${key.split("/").map(encodeURIComponent).join("/")}` : null);
