// Storefront service worker: push notifications, cached assets, and the offline library
// (books saved from the reader live in the "bm-offline" cache and open without a network).
const CACHE = "bm-v2", OFF = "bm-offline";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/assets/market.css", "/assets/base.css", "/assets/store.css", "/assets/brand/mark-192.png"]))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE && x !== OFF).map((x) => caches.delete(x))))); self.clients.claim(); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/offline-files/")) { e.respondWith(caches.match(e.request).then((r) => r || new Response("", { status: 404 }))); return; }
  if (u.pathname.startsWith("/assets/") || u.pathname.startsWith("/vendor/pdfjs/")) {
    e.respondWith(caches.match(e.request).then((hit) => {
      const net = fetch(e.request).then((r) => { if (r.ok) { const cl = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cl)); } return r; });
      return hit ? (net.catch(() => hit), hit) : net;
    }));
    return;
  }
  // Pages: network first; without a network, the offline library.
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(async () => (await caches.match("/offline")) || (await caches.match(e.request)) || new Response("<h1 dir=rtl>لا يوجد اتصال</h1>", { headers: { "content-type": "text/html; charset=utf-8" } })));
  }
});
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: "سوق بشرى", body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "سوق بشرى", { body: d.body || "", icon: "/assets/brand/mark-192.png", badge: "/assets/brand/mark-96.webp", tag: d.tag, data: { url: d.url || "/" }, dir: "rtl", lang: "ar" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url || "/", location.origin).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => { const w = ws.find((x) => x.url.startsWith(location.origin)); if (w) { w.focus(); return w.navigate(url); } return clients.openWindow(url); }));
});
