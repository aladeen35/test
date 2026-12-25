/* Native bridges for the Android app (Capacitor). Android's WebView has no downloads, no
   window.print() and no Web Share, so each is routed to a native equivalent here:
   - <a download> (CSV, PNG cards, CV PDF) → saved to the app cache, then the system share sheet
   - window.print() → Android print dialog for this page (with "Save as PDF")
   - label printing (HTML at physical size) → Android print dialog for that document
   - navigator.share → system share sheet
   - hardware back button → close the open sheet, go back, or leave the app */
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { onPrefs, effectiveTheme, textSize } from "./prefs.js";

export async function initNative() {
  if (!Capacitor.isNativePlatform()) return;
  const [{ App }, { Filesystem, Directory }, { Share }, { SplashScreen }] = await Promise.all([
    import("@capacitor/app"), import("@capacitor/filesystem"), import("@capacitor/share"), import("@capacitor/splash-screen"),
  ]);
  const W = (a, e) => (window.APP && window.APP.lang === "en" ? e : a);
  const toast = (m, k) => window.APP && window.APP.toast(m, k);

  const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(blob); });
  const safeName = (n) => String(n || "file").replace(/[\\/:*?"<>|]+/g, "-").slice(-120) || "file";
  async function toCache(blob, name) {
    const r = await Filesystem.writeFile({ path: safeName(name), data: await b64(blob), directory: Directory.Cache });
    return r.uri;
  }
  async function saveAndShare(href, name) {
    try {
      const blob = await (await fetch(href)).blob();
      const uri = await toCache(blob, name);
      await Share.share({ title: name, files: [uri], dialogTitle: W("احفظ أو شارك الملف", "Save or share the file") });
    } catch (e) {
      if (!/cancel/i.test(String(e && e.message))) toast(W("تعذّر حفظ الملف.", "Couldn't save the file."), "bad");
    }
  }

  // downloads: programmatic a.click() and taps on <a download>
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download")) { saveAndShare(this.href, this.getAttribute("download") || this.href.split("/").pop()); return; }
    click.call(this);
  };
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest("a[download]");
    if (!a) return;
    e.preventDefault();
    saveAndShare(a.href, a.getAttribute("download") || a.href.split("/").pop());
  }, true);

  // web share → native share sheet (files are written to the cache first)
  navigator.canShare = () => true;
  navigator.share = async (d = {}) => {
    const files = d.files && d.files.length ? await Promise.all([...d.files].map((f) => toCache(f, f.name || "share.png"))) : undefined;
    await Share.share({ title: d.title, text: d.text, url: d.url, files, dialogTitle: W("مشاركة", "Share") });
  };

  // printing
  const bridge = window.AndroidPrint;
  let printDone = null;
  window.__printDone = () => { const f = printDone; printDone = null; f && f(); };
  if (bridge) {
    window.print = () => new Promise((res) => { printDone = res; bridge.printPage(document.title || "print"); setTimeout(() => window.__printDone(), 120000); });
    const inlineImages = async (html) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      await Promise.all([...doc.images].map(async (img) => {
        const src = img.getAttribute("src");
        if (!src || src.startsWith("data:")) return;
        try { const blob = await (await fetch(new URL(src, location.href))).blob(); img.src = "data:" + blob.type + ";base64," + (await b64(blob)); } catch { /* leave it */ }
      }));
      doc.querySelectorAll('link[rel="stylesheet"]').forEach((l) => l.remove()); // the print WebView is offline: system fonts
      return "<!doctype html>" + doc.documentElement.outerHTML;
    };
    window.NativePrint = { async html(html, title) { bridge.printHtml(await inlineImages(html), title || "print"); } };
  }

  // status/navigation bar icons follow the theme; text size goes through the WebView's text zoom
  const bars = () => SystemBars.setStyle({ style: effectiveTheme() === "light" ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
  const zoom = () => window.AndroidApp && window.AndroidApp.setTextZoom(Math.round(textSize() * 100));
  bars(); zoom();
  onPrefs((c) => { if (c.theme) bars(); if (c.textSize) zoom(); });

  // hardware back
  App.addListener("backButton", () => {
    const open = document.querySelector(".sdlg.open, .share-sheet:not([hidden]), .drawer.open");
    if (open) { const c = open.querySelector("[data-close], [data-sclose]"); if (c) c.click(); else open.classList.remove("open"); return; }
    if (document.documentElement.classList.contains("sheet-open")) return;
    const h = location.hash.replace(/^#\/?/, "");
    if (h) history.back(); else App.exitApp();
  });

  SplashScreen.hide();
}
