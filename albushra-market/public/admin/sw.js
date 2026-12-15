// Admin phone app service worker: instant push notifications with actions,
// app-icon badge with the number of things waiting, and an app-shell cache.
const CACHE = "bm-admin-v1";
const SHELL = ["/", "/admin.css", "/admin.js", "/charts.js", "/assets/lib.js", "/assets/base.css", "/assets/qr.js", "/icons/admin-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x))))); self.clients.claim(); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  // Network first (always fresh when online), cache as the offline fallback.
  e.respondWith(fetch(e.request).then((r) => { if (r.ok && (SHELL.includes(u.pathname) || u.pathname.startsWith("/assets/"))) { const cl = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cl)); } return r; })
    .catch(() => caches.match(e.request).then((hit) => hit || (e.request.mode === "navigate" ? caches.match("/") : undefined))));
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: "سوق بشرى", body: e.data ? e.data.text() : "" }; }
  const actions = [{ action: "open", title: "فتح" }];
  if (/^submission|^kyc|^payment|^payout|^refund|^report/.test(d.kind || "")) actions.push({ action: "queue", title: "الطابور" });
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || "سوق بشرى", {
      body: d.body || "", icon: "/icons/admin-192.png", badge: "/icons/badge-96.png", tag: d.tag || d.kind, renotify: true,
      requireInteraction: !!d.urgent, vibrate: d.urgent ? [200, 100, 200, 100, 400] : [120], data: { url: d.url || "/", kind: d.kind }, actions, dir: "rtl", lang: "ar", timestamp: d.at || Date.now(),
    });
    // Badge = everything waiting for the team (works on installed apps).
    try {
      const r = await fetch("/api/admin/badges", { credentials: "same-origin" });
      if (r.ok) { const b = await r.json(); const n = (b.reviews || 0) + (b.kyc || 0) + (b.payments || 0) + (b.refunds || 0) + (b.payouts || 0) + (b.reports || 0); if (self.navigator.setAppBadge) n ? self.navigator.setAppBadge(n) : self.navigator.clearAppBadge(); }
    } catch {}
    const ws = await clients.matchAll({ type: "window" });
    ws.forEach((w) => w.postMessage({ type: "push", title: d.title }));
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const kind = (e.notification.data && e.notification.data.kind) || "";
  let url = (e.notification.data && e.notification.data.url) || "/";
  if (e.action === "queue") url = kind.startsWith("kyc") ? "/kyc" : /^payment/.test(kind) ? "/payments" : /^payout/.test(kind) ? "/payouts" : /^refund/.test(kind) ? "/refunds" : /^report/.test(kind) ? "/reports" : "/review";
  const target = new URL(url, location.origin).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    const w = ws.find((x) => x.url.startsWith(location.origin));
    if (w) { w.focus(); return w.navigate(target); }
    return clients.openWindow(target);
  }));
});
