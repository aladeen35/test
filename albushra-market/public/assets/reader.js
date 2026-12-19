// In-site PDF reader (pdf.js). Pages render lazily as you scroll; paid books carry the
// reader's watermark drawn into every page; samples end with a buy prompt.
import { $, $$, esc, ar, money, api, ApiError } from "/assets/lib.js";

const root = $("[data-reader]");
if (root) start().catch((e) => { $(".rmsg", root).innerHTML = `<div class="empty"><p>${esc(e.message || "تعذّر فتح الكتاب")}</p></div>`; });

async function start() {
  const id = root.dataset.reader, back = root.dataset.back;
  const msg = $(".rmsg", root), wrap = $(".rpages", root), end = $(".rend", root), pageLbl = $(".rpage", root);
  let info;
  try { info = await api(`/api/items/${id}/read`, { method: "POST", body: {} }); }
  catch (e) {
    msg.innerHTML = `<div class="empty"><p>${esc(e.message)}</p>${e instanceof ApiError && e.data?.login ? `<a class="btn" href="/login?next=${encodeURIComponent(location.pathname)}">تسجيل الدخول</a>` : `<a class="btn" href="${esc(back)}">رجوع</a>`}</div>`;
    return;
  }
  if (info.mode === "none") { msg.innerHTML = `<div class="empty"><p>${esc(info.reason)}</p><a class="btn" href="${esc(back)}">رجوع لصفحة الكتاب</a></div>`; return; }

  const pdfjs = await import("/vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ url: info.url, isEvalSupported: false, rangeChunkSize: 262144, useSystemFonts: true }).promise;
  msg.remove();
  const N = doc.numPages, key = `bm_read_${id}`;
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
  const sizeAll = () => { wrap.style.setProperty("--zoom", zoom); };
  sizeAll();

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
      // Phones: keep only a window of rendered pages in memory.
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
    end.innerHTML = `<b>نهاية العيّنة</b><p>قرأت ${ar(N)} صفحة${info.pages ? ` من ${ar(info.pages)}` : ""}. اشترِ الكتاب لإكمال القراءة وتنزيله${info.price ? ` بـ ${money(info.price)}` : ""}.</p><a class="btn install" href="${esc(back)}">شراء الكتاب</a>`;
  }
  wrap.addEventListener("contextmenu", (e) => e.preventDefault());
  $$("[data-z]", root).forEach((b) => b.addEventListener("click", () => {
    zoom = Math.min(2.5, Math.max(1, Math.round((zoom + Number(b.dataset.z) * 0.25) * 100) / 100));
    localStorage.setItem("bm_read_zoom", String(zoom));
    sizeAll();
    for (const d of [...rendered]) { delete d.dataset.state; rendered.delete(d); }
    pages.forEach((d) => { io.unobserve(d); io.observe(d); });
    pages[current - 1].scrollIntoView({ block: "start" });
  }));
  $("[data-night]", root).addEventListener("click", () => root.classList.toggle("night"));
}

// Diagonal, tiled, semi-transparent: visible in any screenshot, light enough to read through.
function watermark(ctx, w, h, text) {
  const fs = Math.max(12, Math.round(w / 30));
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = "#1b2a4a";
  ctx.font = `600 ${fs}px "IBM Plex Sans Arabic", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 6);
  const tw = ctx.measureText(text).width + fs * 4;
  for (let y = -h; y < h; y += fs * 6) for (let x = -w; x < w; x += tw) ctx.fillText(text, x + ((y / (fs * 6)) % 2 ? tw / 2 : 0), y);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = "#333";
  ctx.font = `${Math.round(fs * 0.55)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(`مرخّص لـ ${text} — سوق بشرى الرقمي`, w / 2, h - fs * 0.5);
  ctx.restore();
}
