/* Writes public/privacy.html (a plain page for the Play Store listing) from the site's privacy
   route. Build first, serve dist/ on port 8791, then: node tools/make-privacy.cjs */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const part = async (lang) => {
    await p.goto("http://localhost:8791/index.html");
    await p.evaluate((l) => localStorage.setItem("ab:lang", JSON.stringify(l)), lang);
    await p.goto("http://localhost:8791/index.html#/privacy"); await p.reload(); await p.waitForTimeout(1500);
    return p.evaluate(() => ({ h: document.querySelector(".ph h1").textContent, sub: document.querySelector(".ph p").textContent, body: document.querySelector("#app .article").innerHTML }));
  };
  const ar = await part("ar"), en = await part("en");
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>سياسة الخصوصية | Privacy policy — Quality Tools</title>
<style>:root{color-scheme:dark}body{margin:0;background:#141414;color:#f2f2f2;font:16px/1.85 "IBM Plex Sans Arabic","Noto Sans Arabic",system-ui,sans-serif}main{max-width:780px;margin:0 auto;padding:32px 18px 60px}h1{font-size:28px;margin:0 0 4px}h2{font-size:19px;color:#ddb03f;margin:26px 0 6px}p,li{color:#d2d2d2}a{color:#ddb03f}.en{direction:ltr;text-align:left;border-top:1px solid #333;margin-top:44px;padding-top:24px}svg{display:none}</style></head>
<body><main><h1>${ar.h}</h1><p>${ar.sub}</p>${ar.body}<div class="en" lang="en" dir="ltr"><h1>${en.h}</h1><p>${en.sub}</p>${en.body}</div></main></body></html>`;
  fs.writeFileSync(path.resolve(__dirname, "../public/privacy.html"), html);
  await b.close(); console.log("privacy.html written", html.length);
})();
