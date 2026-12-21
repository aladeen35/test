// Reader (pdf.js) and audiobook player, online or from the offline library.
// Paid books carry the reader's watermark in every page; samples end with a buy prompt.
import { $, $$, esc, ar, money, api, toast, ApiError } from "/assets/lib.js";

const OFF = "bm-offline", IDX = "/offline-files/index.json";
const offline = {
  async list() { try { const r = await (await caches.open(OFF)).match(IDX); return r ? await r.json() : []; } catch { return []; } },
  async save(entry, blob) {
    const c = await caches.open(OFF);
    await c.put(`/offline-files/${entry.id}`, new Response(blob, { headers: { "content-type": entry.audio ? "audio/mpeg" : "application/pdf" } }));
    if (entry.icon) try { await c.add(entry.icon); } catch {}
    await c.addAll(["/offline", "/assets/reader.js", "/assets/lib.js", "/assets/market.js", "/assets/store.css", "/assets/market.css", "/assets/glass.css", "/assets/motion.css", "/assets/boot.js", "/assets/i18n/client.js", "/assets/i18n/engine.js", "/assets/i18n/en.js", "/assets/i18n/en-messages.js", "/vendor/pdfjs/pdf.min.mjs", "/vendor/pdfjs/pdf.worker.min.mjs"]).catch(() => {});
    const list = (await this.list()).filter((x) => x.id !== entry.id);
    list.unshift({ ...entry, savedAt: Date.now(), bytes: blob.size });
    await c.put(IDX, new Response(JSON.stringify(list), { headers: { "content-type": "application/json" } }));
  },
  async remove(id) {
    const c = await caches.open(OFF);
    await c.delete(`/offline-files/${id}`);
    await c.put(IDX, new Response(JSON.stringify((await this.list()).filter((x) => x.id !== id)), { headers: { "content-type": "application/json" } }));
  },
  async blobUrl(id) { const r = await (await caches.open(OFF)).match(`/offline-files/${id}`); return r ? URL.createObjectURL(await r.blob()) : null; },
};

const reader = $("[data-reader]"), listen = $("[data-listen]"), offPage = $("[data-offline]");
if (reader) online(reader, false).catch(fatal(reader));
if (listen) online(listen, true).catch(fatal(listen));
if (offPage) offlineLibrary(offPage);

function fatal(root) { return (e) => { const m = $(".rmsg,.lmsg", root); if (m) m.innerHTML = `<div class="empty"><p>${esc(e.message || "تعذّر الفتح")}</p></div>`; }; }

async function online(root, isAudio) {
  const id = root.dataset.reader || root.dataset.listen, back = root.dataset.back;
  const msg = $(".rmsg,.lmsg", root);
  let info;
  try { info = await api(`/api/items/${id}/read`, { method: "POST", body: {} }); }
  catch (e) {
    msg.innerHTML = `<div class="empty"><p>${esc(e.message)}</p>${e instanceof ApiError && e.data?.login ? `<a class="btn" href="/login?next=${encodeURIComponent(location.pathname)}">تسجيل الدخول</a>` : `<a class="btn" href="${esc(back)}">رجوع</a>`}</div>`;
    return;
  }
  if (info.mode === "none") { msg.innerHTML = `<div class="empty"><p>${esc(info.reason)}</p><a class="btn" href="${esc(back)}">رجوع لصفحة الكتاب</a></div>`; return; }
  const saveBtn = $("[data-save]", root);
  if (info.mode === "full" && "caches" in window && saveBtn) {
    const saved = (await offline.list()).some((x) => x.id === id);
    saveBtn.hidden = false;
    if (saved) { saveBtn.classList.add("on"); saveBtn.title = "محفوظ على هذا الجهاز"; }
    saveBtn.addEventListener("click", async () => {
      saveBtn.disabled = true;
      try {
        toast("جارٍ الحفظ للقراءة دون اتصال…");
        const blob = await (await fetch(info.url)).blob();
        await offline.save({ id, title: root.dataset.title, audio: !!isAudio, watermark: info.watermark || null, icon: $(".lcover", root)?.getAttribute("src") || null, back }, blob);
        saveBtn.classList.add("on");
        toast("حُفظ ✓ تجده في «مكتبتي دون اتصال»", "ok");
        window.AlBushraNative?.haptic?.("success");
      } catch { toast("تعذّر الحفظ، تأكد من المساحة والاتصال", "err"); }
      saveBtn.disabled = false;
    });
  }
  if (isAudio) return player(root, { url: info.url, mode: info.mode, price: info.price, back, sampleMinutes: info.sampleMinutes, minutes: info.minutes, id });
  return pdfView(root, { url: info.url, mode: info.mode, watermark: info.watermark, pages: info.pages, price: info.price, back, id });
}

// ------------------------------------------------------------ PDF
async function pdfView(root, info) {
  const msg = $(".rmsg", root), wrap = $(".rpages", root), end = $(".rend", root), pageLbl = $(".rpage", root);
  const pdfjs = await import("/vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ url: info.url, isEvalSupported: false, rangeChunkSize: 262144, useSystemFonts: true }).promise;
  msg.remove();
  const N = doc.numPages, key = `bm_read_${info.id}`;
  let zoom = Number(localStorage.getItem("bm_read_zoom") || 1);
  const first = await doc.getPage(1);
  const ratio = first.getViewport({ scale: 1 }).height / first.getViewport({ scale: 1 }).width;
  const pages = [];
  for (let n = 1; n <= N; n++) {
    const d = document.createElement("div");
    d.className = "pg"; d.dataset.n = n; d.style.aspectRatio = `1 / ${ratio}`;
    d.innerHTML = `<canvas aria-label="صفحة ${n}"></canvas><span class="pgn">${ar(n)}</span>`;
    wrap.append(d); pages.push(d);
  }
  const rendered = new Set();
  let current = 1;
  wrap.style.setProperty("--zoom", zoom);
  async function render(d) {
    if (d.dataset.state) return;
    d.dataset.state = "busy";
    try {
      const page = await doc.getPage(Number(d.dataset.n));
      const base = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const vp = page.getViewport({ scale: (d.clientWidth / base.width) * dpr });
      const cv = $("canvas", d);
      cv.width = Math.floor(vp.width); cv.height = Math.floor(vp.height);
      d.style.aspectRatio = `${base.width} / ${base.height}`;
      const ctx = cv.getContext("2d");
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      if (info.watermark) watermark(ctx, cv.width, cv.height, info.watermark);
      d.dataset.state = "done";
      rendered.add(d);
      if (rendered.size > 12) for (const o of [...rendered].sort((a, b) => Math.abs(b.dataset.n - current) - Math.abs(a.dataset.n - current)).slice(0, rendered.size - 12)) {
        const c2 = $("canvas", o); c2.width = c2.height = 0; delete o.dataset.state; rendered.delete(o);
      }
    } catch { delete d.dataset.state; }
  }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) render(e.target); }), { rootMargin: "800px 0px" });
  pages.forEach((d) => io.observe(d));
  const track = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting && e.intersectionRatio > 0.4) {
      current = Number(e.target.dataset.n);
      pageLbl.textContent = `${ar(current)} / ${ar(info.mode === "sample" ? N : (info.pages || N))}`;
      localStorage.setItem(key, String(current));
    }
  }, { threshold: [0.4] });
  pages.forEach((d) => track.observe(d));
  pageLbl.textContent = `${ar(1)} / ${ar(N)}`;
  const saved = Number(localStorage.getItem(key) || 0);
  if (saved > 1 && saved <= N) setTimeout(() => pages[saved - 1].scrollIntoView({ block: "start" }), 50);
  if (info.mode === "sample") {
    end.hidden = false;
    end.innerHTML = `<b>نهاية العيّنة</b><p>قرأت ${ar(N)} صفحة${info.pages ? ` من ${ar(info.pages)}` : ""}. اشترِ الكتاب لإكمال القراءة وتنزيله${info.price ? ` بـ ${money(info.price)}` : ""}.</p><a class="btn install" href="${esc(info.back)}">شراء الكتاب</a>`;
  }
  wrap.addEventListener("contextmenu", (e) => e.preventDefault());
  $$("[data-z]", root).forEach((b) => b.addEventListener("click", () => {
    zoom = Math.min(2.5, Math.max(1, Math.round((zoom + Number(b.dataset.z) * 0.25) * 100) / 100));
    localStorage.setItem("bm_read_zoom", String(zoom));
    wrap.style.setProperty("--zoom", zoom);
    for (const d of [...rendered]) { delete d.dataset.state; rendered.delete(d); }
    pages.forEach((d) => { io.unobserve(d); io.observe(d); });
    pages[current - 1].scrollIntoView({ block: "start" });
  }));
  $("[data-night]", root)?.addEventListener("click", () => root.classList.toggle("night"));
}

function watermark(ctx, w, h, text) {
  const fs = Math.max(12, Math.round(w / 30));
  ctx.save();
  ctx.globalAlpha = 0.12; ctx.fillStyle = "#1b2a4a";
  ctx.font = `600 ${fs}px "IBM Plex Sans Arabic", system-ui, sans-serif`;
  ctx.textAlign = "center"; ctx.translate(w / 2, h / 2); ctx.rotate(-Math.PI / 6);
  const tw = ctx.measureText(text).width + fs * 4;
  for (let y = -h; y < h; y += fs * 6) for (let x = -w; x < w; x += tw) ctx.fillText(text, x + ((y / (fs * 6)) % 2 ? tw / 2 : 0), y);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.5; ctx.fillStyle = "#333";
  ctx.font = `${Math.round(fs * 0.55)}px system-ui, sans-serif`; ctx.textAlign = "center";
  ctx.fillText(`مرخّص لـ ${text} — سوق بشرى الرقمي`, w / 2, h - fs * 0.5);
  ctx.restore();
}

// ------------------------------------------------------------ audio
const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? `${ar(h)}:` : ""}${h ? String(m).padStart(2, "0") : ar(m)}:${String(x).padStart(2, "0")}`.replace(/\d/g, (d) => ar(Number(d))); };
function player(root, info) {
  const a = $("audio", root), msg = $(".lmsg", root), ctl = $(".lctl", root), end = $(".rend", root);
  const seek = $(".lseek", root), cur = $(".lcur", root), dur = $(".ldur", root), play = $(".lplay", root), rateBtn = $("[data-rate]", root);
  const key = `bm_listen_${info.id}`, RATES = [1, 1.25, 1.5, 2, 0.75];
  a.src = info.url;
  a.preload = "metadata";
  msg.remove(); ctl.hidden = false;
  const playIcon = play.innerHTML, pauseIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke-linecap="round"/></svg>';
  a.addEventListener("loadedmetadata", () => {
    dur.textContent = fmt(a.duration);
    const at = Number(localStorage.getItem(key) || 0);
    if (at > 5 && at < a.duration - 5) a.currentTime = at;
  });
  a.addEventListener("timeupdate", () => {
    if (a.duration) seek.value = String(Math.round((a.currentTime / a.duration) * 1000));
    cur.textContent = fmt(a.currentTime);
    if (Math.round(a.currentTime) % 5 === 0) localStorage.setItem(key, String(Math.floor(a.currentTime)));
  });
  a.addEventListener("play", () => { play.innerHTML = pauseIcon; play.setAttribute("aria-label", "إيقاف مؤقت"); });
  a.addEventListener("pause", () => { play.innerHTML = playIcon; play.setAttribute("aria-label", "تشغيل"); });
  a.addEventListener("ended", () => {
    if (info.mode === "sample") {
      end.hidden = false;
      end.innerHTML = `<b>نهاية العيّنة</b><p>استمعت لأول ${ar(info.sampleMinutes || 5)} دقائق${info.minutes ? ` من ${ar(info.minutes)} دقيقة` : ""}. اشترِ الكتاب لتكمل الاستماع${info.price ? ` بـ ${money(info.price)}` : ""}.</p><a class="btn install" href="${esc(info.back)}">شراء الكتاب الصوتي</a>`;
    }
  });
  play.addEventListener("click", () => (a.paused ? a.play() : a.pause()));
  seek.addEventListener("input", () => { if (a.duration) a.currentTime = (Number(seek.value) / 1000) * a.duration; });
  $$("[data-skip]", root).forEach((b) => b.addEventListener("click", () => { a.currentTime = Math.max(0, Math.min(a.duration || 0, a.currentTime + Number(b.dataset.skip))); }));
  let ri = 0;
  rateBtn.addEventListener("click", () => { ri = (ri + 1) % RATES.length; a.playbackRate = RATES[ri]; rateBtn.textContent = `${ar(RATES[ri])}×`; });
  if ("mediaSession" in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: root.dataset.title, artist: "سوق بشرى", artwork: $(".lcover", root) ? [{ src: $(".lcover", root).src, sizes: "512x512" }] : [] });
    navigator.mediaSession.setActionHandler("seekbackward", () => { a.currentTime = Math.max(0, a.currentTime - 15); });
    navigator.mediaSession.setActionHandler("seekforward", () => { a.currentTime = a.currentTime + 30; });
    navigator.mediaSession.setActionHandler("play", () => a.play());
    navigator.mediaSession.setActionHandler("pause", () => a.pause());
  }
}

// ------------------------------------------------------------ offline library
async function offlineLibrary(root) {
  const box = $(".olist", root);
  const paint = async () => {
    const list = "caches" in window ? await offline.list() : [];
    if (!list.length) { box.innerHTML = `<div class="empty"><p>لم تحفظ شيئاً بعد. افتح كتاباً اشتريته واضغط زر الحفظ في القارئ.</p><a class="btn" href="/account/library">مكتبتي</a></div>`; return; }
    box.innerHTML = `<div class="list">${list.map((x) => `<div class="li"><span class="phs ${x.audio ? "aud" : ""}"></span><span><b>${esc(x.title)}</b><small>${x.audio ? "كتاب صوتي" : "كتاب"} • ${ar(Math.round((x.bytes || 0) / 1048576 * 10) / 10)} م.ب</small></span><span style="display:flex;gap:6px"><button class="btn sm primary" data-open="${esc(x.id)}">${x.audio ? "استمع" : "اقرأ"}</button><button class="btn sm ghost" data-del="${esc(x.id)}" aria-label="حذف من الجهاز">حذف</button></span></div>`).join("")}</div>`;
    $$("[data-del]", box).forEach((b) => b.addEventListener("click", async () => { await offline.remove(b.dataset.del); paint(); }));
    $$("[data-open]", box).forEach((b) => b.addEventListener("click", () => openOffline(list.find((x) => x.id === b.dataset.open))));
  };
  async function openOffline(x) {
    const url = await offline.blobUrl(x.id);
    if (!url) return toast("الملف غير موجود، احفظه مرة أخرى", "err");
    if (x.audio) {
      root.innerHTML = `<div class="listen" data-title="${esc(x.title)}"><header class="rbar"><a class="rback" href="/offline" aria-label="رجوع">‹</a><b class="rtitle">${esc(x.title)}</b></header>
        <div class="lcard"><h1>${esc(x.title)}</h1><div class="lmsg"></div><audio hidden></audio><div class="lctl" hidden><input type="range" class="lseek" min="0" max="1000" value="0" aria-label="موضع الاستماع"><div class="ltime"><span class="lcur">0:00</span><span class="ldur">0:00</span></div>
        <div class="lbtns"><button type="button" data-skip="-15" aria-label="رجوع 15 ثانية">−١٥</button><button type="button" class="lplay" aria-label="تشغيل"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7L8 5Z"/></svg></button><button type="button" data-skip="30" aria-label="تقديم 30 ثانية">+٣٠</button></div><div class="lrate"><button type="button" data-rate>١×</button></div></div><div class="rend" hidden></div></div></div>`;
      player($(".listen", root), { url, mode: "full", id: x.id });
    } else {
      root.innerHTML = `<div class="reader"><header class="rbar"><a class="rback" href="/offline" aria-label="رجوع">‹</a><b class="rtitle">${esc(x.title)}</b><span class="rpage"></span><span class="rtools"><button type="button" data-z="-1" aria-label="تصغير">−</button><button type="button" data-z="1" aria-label="تكبير">+</button><button type="button" data-night aria-label="قراءة ليلية">☾</button></span></header><div class="rmsg"><div class="spin"></div></div><div class="rpages" dir="ltr"></div><div class="rend" hidden></div></div>`;
      document.body.dataset.page = "reader";
      pdfView($(".reader", root), { url, mode: "full", watermark: x.watermark, id: x.id });
    }
  }
  paint();
}
