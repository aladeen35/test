/* Generates the Android launcher icons, splash screens and the Play Store icon + feature graphic
   from public/assets/logo-mark.png. Run: node tools/make-app-assets.cjs  (needs Playwright). */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const RES = path.join(ROOT, "android/app/src/main/res");
const STORE = path.join(ROOT, "store/graphics");
const logo = "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "public/assets/logo-mark.png")).toString("base64");
const fontAr = fs.readFileSync(path.join(ROOT, "node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-700-normal.woff2")).toString("base64");
const fontArL = fs.readFileSync(path.join(ROOT, "node_modules/@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-700-normal.woff2")).toString("base64");
const fontEn = fs.readFileSync(path.join(ROOT, "node_modules/@fontsource/inter/files/inter-latin-800-normal.woff2")).toString("base64");
const FONTS = `@font-face{font-family:A;src:url(data:font/woff2;base64,${fontAr});unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}@font-face{font-family:A;src:url(data:font/woff2;base64,${fontArL});unicode-range:U+0000-00FF,U+2000-206F}@font-face{font-family:E;src:url(data:font/woff2;base64,${fontEn})}`;
const BG = "radial-gradient(120% 90% at 50% 0%, #2a2213 0%, #161616 55%, #0f0f0f 100%)";

const page = (w, h, body, css = "") => `<!doctype html><html><head><meta charset="utf-8"><style>${FONTS}*{margin:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;background:transparent}${css}</style></head><body>${body}</body></html>`;
// full icon (legacy launcher, Play Store): rounded square / circle
const fullIcon = (s, shape) => page(s, s, `<div class="i"><img src="${logo}"></div>`,
  `.i{width:${s}px;height:${s}px;border-radius:${shape === "round" ? "50%" : shape === "square" ? "0" : Math.round(s * 0.22) + "px"};background:${BG};display:grid;place-items:center;position:relative;overflow:hidden}
   .i::after{content:"";position:absolute;inset:${Math.round(s * 0.07)}px;border-radius:inherit;border:${Math.max(1, Math.round(s * 0.012))}px solid rgba(221,176,63,.35)}
   img{width:${Math.round(s * 0.6)}px;height:auto;position:relative;top:${Math.round(s * 0.01)}px}`);
// adaptive foreground: transparent, logo inside the 66% safe zone
const foreground = (s) => page(s, s, `<div class="i"><img src="${logo}"></div>`, `.i{width:${s}px;height:${s}px;display:grid;place-items:center}img{width:${Math.round(s * 0.5)}px;height:auto}`);
const splash = (w, h) => { const m = Math.min(w, h); return page(w, h, `<div class="s"><img src="${logo}"><b>أدوات الجودة</b><small>QUALITY TOOLS</small></div>`,
  `.s{width:${w}px;height:${h}px;background:#121212;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(m * 0.03)}px}
   img{width:${Math.round(m * 0.34)}px;height:auto;margin-bottom:${Math.round(m * 0.02)}px}
   b{font:700 ${Math.round(m * 0.075)}px A;color:#fff}small{font:800 ${Math.round(m * 0.03)}px E;letter-spacing:.3em;color:#ddb03f}`); };
const feature = () => page(1024, 500, `<div class="f"><div class="t"><small>ENG. ALAELDEEN OMER</small><b>أدوات الجودة<br>وسلامة الغذاء</b><p>37 أداة عملية · قاموس 500 مصطلح · مكتبة مراجع</p></div><div class="l"><img src="${logo}"></div></div>`,
  `.f{width:1024px;height:500px;background:${BG};display:flex;align-items:center;justify-content:space-between;padding:0 70px;direction:rtl}
   .t{display:grid;gap:14px}small{font:800 16px E;letter-spacing:.28em;color:#ddb03f;direction:ltr;text-align:right}
   b{font:700 58px/1.15 A;color:#fff}p{font:700 22px A;color:#c9c2b4}
   .l{width:300px;height:300px;border-radius:66px;border:2px solid rgba(221,176,63,.4);display:grid;place-items:center;background:rgba(0,0,0,.25)}.l img{width:190px}`);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const shot = async (html, w, h, out, omitBackground = false) => {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(html); await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: out, omitBackground, clip: { x: 0, y: 0, width: w, height: h } });
  };
  const D = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(D)) {
    const ic = Math.round(48 * k), fg = Math.round(108 * k);
    await shot(fullIcon(ic, "rounded"), ic, ic, `${RES}/mipmap-${d}/ic_launcher.png`, true);
    await shot(fullIcon(ic, "round"), ic, ic, `${RES}/mipmap-${d}/ic_launcher_round.png`, true);
    await shot(foreground(fg), fg, fg, `${RES}/mipmap-${d}/ic_launcher_foreground.png`, true);
    const pw = Math.round(320 * k), ph = Math.round(480 * k);
    await shot(splash(pw, ph), pw, ph, `${RES}/drawable-port-${d}/splash.png`);
    await shot(splash(ph, pw), ph, pw, `${RES}/drawable-land-${d}/splash.png`);
  }
  await shot(splash(480, 320), 480, 320, `${RES}/drawable/splash.png`);
  await shot(fullIcon(512, "square"), 512, 512, `${STORE}/icon-512.png`);
  await shot(feature(), 1024, 500, `${STORE}/feature-graphic-1024x500.png`);
  await b.close();
  console.log("assets written");
})();
