/* Paid features. Three one-time Google Play products (no subscription):
     labels_pack → the label & code tools
     plans_pack  → the planning tools
     pro_all     → everything: both packs, the Pro-only tools, branded reports and the monthly report
   Google Play is the source of truth; the last confirmed answer is cached so purchases also work
   offline. The cache is outside the "ab:" keys, so a backup file never carries a purchase. */
import { Capacitor } from "@capacitor/core";
const A = window.APP;
const DEMO = import.meta.env.VITE_STORE_DEMO === "1"; // demo build only: simulated purchases, never for Play
const KEY = DEMO ? "qt:owned-demo" : "qt:owned";
const TTL = 30 * 864e5; // without one successful check in 30 days, ask Google Play again

export const PACKS = {
  labels_pack: { icon: "tag", cat: "practical", t: { ar: "حزمة الملصقات والرموز", en: "Labels & codes pack" }, d: { ar: "كل ما يُطبع على المنتج: بطاقات وملصقات وباركود وQR.", en: "Everything printed on the product: labels, stickers, barcodes and QR." }, tools: ["prodlabel", "batchcode", "preplabel", "ean13", "prodcard"] },
  plans_pack: { icon: "shield", cat: "plans", t: { ar: "حزمة الخطط", en: "Plans pack" }, d: { ar: "خطط سلامة الغذاء الجاهزة للتدقيق.", en: "Audit-ready food safety plans." }, tools: ["haccp", "allergens", "recall", "sampling", "suppliers", "cleaning"] },
};
export const PRO = "pro_all";
export const PRO_TOOLS = ["kpi", "visits", "training", "shelflife"];

const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && Array.isArray(v.ids) && Date.now() - v.at < TTL ? v.ids : []; } catch { return []; } };
let owned = load();
const pending = new Set();
const listeners = new Set();
export const onStore = (f) => listeners.add(f);
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const setOwned = (ids) => { const changed = !same(ids, owned); owned = ids; try { localStorage.setItem(KEY, JSON.stringify({ ids, at: Date.now() })); } catch { /* storage off */ } if (changed) listeners.forEach((f) => f()); };

export const owns = (id) => owned.includes(id);
export const isPro = () => owns(PRO);
export const packOf = (tool) => Object.keys(PACKS).find((p) => PACKS[p].tools.includes(tool)) || null;
/** "" = open, "pack" = needs its pack (or Pro), "pro" = Pro only */
export const lockOf = (tool) => {
  if (isPro()) return "";
  const p = packOf(tool);
  if (p) return owns(p) ? "" : "pack";
  return PRO_TOOLS.includes(tool) ? "pro" : "";
};
export const isPending = (id) => pending.has(id);

/* ---------- Google Play ---------- */
const IDS = [...Object.keys(PACKS), PRO];
let api = null;
async function play() {
  if (DEMO || !Capacitor.isNativePlatform()) return null;
  if (!api) api = import("@capgo/native-purchases");
  // the module, not the plugin: a Capacitor plugin returned from an async function is mistaken for a promise
  return await api;
}
const state = (p) => String(p.purchaseState); // Android: "1" purchased, "2" pending

/** Re-reads purchases from Google Play. Returns false when Play can't answer (keeps the cache). */
export async function refresh() {
  if (DEMO) return true;
  try {
    const m = await play(); if (!m) return false;
    const np = m.NativePurchases;
    const { purchases } = await np.getPurchases({ productType: "inapp" });
    const mine = purchases.filter((p) => IDS.includes(p.productIdentifier));
    const before = pending.size; pending.clear();
    mine.filter((p) => state(p) === "2").forEach((p) => pending.add(p.productIdentifier));
    const paid = mine.filter((p) => state(p) === "1");
    // Play refunds a purchase that isn't acknowledged within three days
    await Promise.all(paid.filter((p) => p.isAcknowledged === false).map((p) => np.acknowledgePurchase({ purchaseToken: p.purchaseToken }).catch(() => {})));
    setOwned([...new Set(paid.map((p) => p.productIdentifier))]);
    if (before !== pending.size) listeners.forEach((f) => f());
    return true;
  } catch { return false; }
}

let priceCache = null;
/** { productId: "localized price" } straight from Google Play, or null when the store isn't reachable. */
export async function prices() {
  if (DEMO) return { labels_pack: "تجريبي", plans_pack: "تجريبي", pro_all: "تجريبي" };
  if (priceCache) return priceCache;
  try {
    const m = await play(); if (!m) return null;
    const np = m.NativePurchases;
    const { products } = await np.getProducts({ productIdentifiers: IDS, productType: "inapp" });
    const out = {}; products.forEach((p) => { out[p.identifier] = p.priceString; });
    if (Object.keys(out).length) priceCache = out;
    return priceCache;
  } catch { return null; }
}

/** Buys a product: "owned" | "pending" | "cancelled" | "error" */
export async function buy(id) {
  if (DEMO) { setOwned([...new Set([...owned, id])]); return "owned"; }
  const m = await play(); if (!m) return "error";
  let failed = null;
  try { await m.NativePurchases.purchaseProduct({ productIdentifier: id, productType: "inapp", quantity: 1 }); } catch (e) { failed = e; }
  // never trust the callback alone: ask Play what this account owns now
  await refresh();
  if (owns(id)) return "owned";
  if (isPending(id)) return "pending";
  return failed && /cancel/i.test(`${failed.code || ""} ${failed.message || ""}`) ? "cancelled" : "error";
}
export const demo = DEMO;
export const resetDemo = () => DEMO && setOwned([]);

A.storeReady = refresh();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(); });
