/* Living forest: real Riyadh time of day + weather drive the sky, light, clouds,
   rain, fireflies, birds and butterflies, plus a synthesized soundscape
   (birds, doves, wind, rain, thunder, crickets, owl) — no audio files.
   Weather: Open-Meteo (free, no key). Preview any state from the weather chip
   or with ?time=night&wx=rain. */
"use strict";
(function () {
  var LAT = 24.7136, LON = 46.6753;
  var WX_KEY = "tree.wx.v1", SOUND_KEY = "tree.sound";
  var $ = function (id) { return document.getElementById(id); };
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var TIME_NAMES = { night: "ليل", dawn: "فجر", morning: "صباح", noon: "ظهيرة", afternoon: "عصر", sunset: "غروب", dusk: "مساء" };
  var WX_NAMES = { clear: "صافٍ", partly: "غائم جزئيًا", cloudy: "غائم", fog: "ضباب", drizzle: "رذاذ", rain: "مطر", storm: "عاصفة رعدية", dust: "غبار" };
  var WX_ICON = { clear: "☀️", partly: "⛅", cloudy: "☁️", fog: "🌫️", drizzle: "🌦️", rain: "🌧️", storm: "⛈️", dust: "🌪️" };

  /* ---------- palette per time of day ---------- */
  var PHASE = {
    night:     { sky: ["#030817", "#0b1736", "#1b2a4d"], tint: "rgba(8,16,48,.52)", f: [0.52, 0.62, 0, 12], stars: 1, rays: 0, flies: 46 },
    dawn:      { sky: ["#27315f", "#a1708a", "#f6b37a"], tint: "rgba(255,160,120,.14)", f: [0.84, 0.9, 0.1, 0], stars: 0.25, rays: 0.15, flies: 12 },
    morning:   { sky: ["#5aa4e6", "#9fcbef", "#e4f1fb"], tint: "rgba(255,250,235,0)", f: [1.03, 1.02, 0, 0], stars: 0, rays: 0.4, flies: 10 },
    noon:      { sky: ["#3f93e0", "#86c0ef", "#d9ecfb"], tint: "rgba(255,255,245,.04)", f: [1.08, 1.05, 0, 0], stars: 0, rays: 0.3, flies: 8 },
    afternoon: { sky: ["#4f98dc", "#a6c9e6", "#f1e2bd"], tint: "rgba(255,220,150,.06)", f: [1.0, 1.02, 0.06, 0], stars: 0, rays: 0.5, flies: 12 },
    sunset:    { sky: ["#2f3b7a", "#c0647a", "#ffaa5c"], tint: "rgba(255,120,50,.17)", f: [0.9, 1.15, 0.16, 0], stars: 0.05, rays: 0.75, flies: 18 },
    dusk:      { sky: ["#141b45", "#4a3a6e", "#b5687a"], tint: "rgba(40,28,90,.34)", f: [0.7, 0.82, 0.05, 6], stars: 0.6, rays: 0, flies: 34 }
  };

  /* ---------- state ---------- */
  var real = { time: "noon", wx: "clear", temp: null, wind: 8, precip: 0, cloud: 0, sunrise: null, sunset: null, ok: false };
  var preview = { time: null, wx: null };
  var cur = { time: "noon", wx: "clear" };
  try {
    var qs = new URLSearchParams(location.search);
    if (PHASE[qs.get("time")]) preview.time = qs.get("time");
    if (WX_NAMES[qs.get("wx")]) preview.wx = qs.get("wx");
  } catch (e) {}

  /* ---------- Riyadh clock ---------- */
  function riyadhMinutes() {
    var parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    var h = +parts.find(function (p) { return p.type === "hour"; }).value, m = +parts.find(function (p) { return p.type === "minute"; }).value;
    return h * 60 + m;
  }
  // approximate Riyadh sunrise/sunset by month (minutes), used until the API answers
  var SR = [403, 393, 370, 341, 318, 306, 312, 325, 337, 350, 368, 389];
  var SS = [1050, 1072, 1086, 1098, 1111, 1125, 1129, 1114, 1087, 1056, 1035, 1033];
  function sunTimes() {
    if (real.sunrise != null) return [real.sunrise, real.sunset];
    var mo = +new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", month: "numeric" }).format(new Date()) - 1;
    return [SR[mo], SS[mo]];
  }
  function phaseNow() {
    var t = riyadhMinutes(), st = sunTimes(), sr = st[0], ss = st[1];
    if (t < sr - 55 || t > ss + 70) return "night";
    if (t < sr + 35) return "dawn";
    if (t < 11 * 60) return "morning";
    if (t < 14 * 60 + 45) return "noon";
    if (t < ss - 65) return "afternoon";
    if (t < ss + 15) return "sunset";
    return "dusk";
  }
  function hm(s) { var m = /T(\d\d):(\d\d)/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; }

  /* ---------- weather ---------- */
  function wxFromCode(c, dust) {
    if (dust != null && dust > 250) return "dust";
    if (c >= 95) return "storm";
    if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82) || (c >= 71 && c <= 77) || c === 85 || c === 86) return "rain";
    if (c >= 51 && c <= 57) return "drizzle";
    if (c === 45 || c === 48) return "fog";
    if (c === 3) return "cloudy";
    if (c === 1 || c === 2) return "partly";
    return "clear";
  }
  function fetchWeather() {
    try {
      var c = JSON.parse(localStorage.getItem(WX_KEY) || "null");
      if (c && Date.now() - c.at < 15 * 60000) { Object.assign(real, c.real); apply(); return; }
    } catch (e) {}
    var u = "https://api.open-meteo.com/v1/forecast?latitude=" + LAT + "&longitude=" + LON +
      "&current=temperature_2m,weather_code,cloud_cover,precipitation,wind_speed_10m&daily=sunrise,sunset&timezone=Asia%2FRiyadh&forecast_days=1";
    var aq = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + LAT + "&longitude=" + LON + "&current=dust";
    Promise.all([
      fetch(u).then(function (r) { return r.json(); }),
      fetch(aq).then(function (r) { return r.json(); }).catch(function () { return null; })
    ]).then(function (res) {
      var w = res[0];
      if (!w || !w.current) throw new Error("weather");
      var dust = res[1] && res[1].current ? res[1].current.dust : null;
      real.temp = Math.round(w.current.temperature_2m);
      real.wind = w.current.wind_speed_10m || 0;
      real.precip = w.current.precipitation || 0;
      real.cloud = w.current.cloud_cover || 0;
      real.wx = wxFromCode(w.current.weather_code, dust);
      if (w.daily) { real.sunrise = hm(w.daily.sunrise[0]); real.sunset = hm(w.daily.sunset[0]); }
      real.ok = true;
      try { localStorage.setItem(WX_KEY, JSON.stringify({ at: Date.now(), real: real })); } catch (e) {}
      apply();
    }).catch(function () { real.ok = false; apply(); });
  }

  /* ---------- visuals ---------- */
  function hex(c) { c = c.replace("#", ""); return [parseInt(c.substr(0, 2), 16), parseInt(c.substr(2, 2), 16), parseInt(c.substr(4, 2), 16)]; }
  function mix(a, b, t) { var x = hex(a), y = hex(b); return "rgb(" + x.map(function (v, i) { return Math.round(v + (y[i] - v) * t); }).join(",") + ")"; }

  var clouds = [], cloudBox, fauna, fx, fctx, dpr = Math.min(1.5, window.devicePixelRatio || 1);
  var particles = [], flash = 0, nextBolt = 0, rainLevel = 0, dustLevel = 0, fliesN = 10, active = true;

  function apply() {
    cur.time = preview.time || phaseNow();
    cur.wx = preview.wx || real.wx;
    var P = PHASE[cur.time], wx = cur.wx, night = cur.time === "night" || cur.time === "dusk";
    var grey = { clear: 0, partly: 0.12, cloudy: 0.55, fog: 0.6, drizzle: 0.55, rain: 0.7, storm: 0.85, dust: 0.3 }[wx];
    var greyTo = night ? "#22262f" : wx === "dust" ? "#c9a46c" : "#9aa2ad";
    var sky = P.sky.map(function (c) { return mix(c, greyTo, grey); });
    var f = P.f.slice();
    var dim = { clear: 1, partly: 0.98, cloudy: 0.86, fog: 0.9, drizzle: 0.82, rain: 0.74, storm: 0.66, dust: 0.85 }[wx];
    var desat = { clear: 1, partly: 1, cloudy: 0.8, fog: 0.7, drizzle: 0.78, rain: 0.72, storm: 0.66, dust: 0.75 }[wx];
    var root = document.documentElement.style;
    root.setProperty("--sky1", sky[0]); root.setProperty("--sky2", sky[1]); root.setProperty("--sky3", sky[2]);
    root.setProperty("--tint", P.tint);
    root.setProperty("--scene-filter", "brightness(" + (f[0] * dim).toFixed(3) + ") saturate(" + (f[1] * desat).toFixed(3) + ") sepia(" + (f[2] + (wx === "dust" ? 0.35 : 0)).toFixed(2) + ") hue-rotate(" + f[3] + "deg)");
    root.setProperty("--stars", grey > 0.5 ? 0 : P.stars);
    root.setProperty("--moon", cur.time === "night" || cur.time === "dusk" ? (grey > 0.6 ? 0.15 : 1) : 0);
    root.setProperty("--rays", wx === "clear" || wx === "partly" ? P.rays : 0);
    root.setProperty("--haze", wx === "fog" ? "rgba(225,230,235,.42)" : wx === "dust" ? "rgba(196,150,86,.42)" : wx === "storm" ? "rgba(20,24,34,.18)" : "rgba(0,0,0,0)");
    root.setProperty("--cloud-filter", night ? "brightness(.35)" : grey > 0.5 ? "brightness(.72) contrast(.9)" : cur.time === "sunset" || cur.time === "dawn" ? "sepia(.5) saturate(1.6) brightness(1.02)" : "none");
    var nClouds = { clear: 1, partly: 5, cloudy: 9, fog: 6, drizzle: 9, rain: 10, storm: 11, dust: 3 }[wx];
    clouds.forEach(function (c, i) { c.el.style.opacity = i < nClouds ? (grey > 0.5 ? 0.95 : 0.85) : 0; });
    rainLevel = { drizzle: 0.25, rain: 0.7, storm: 1 }[wx] || 0;
    dustLevel = wx === "dust" ? 1 : wx === "fog" ? 0.4 : 0;
    fliesN = rainLevel ? 0 : P.flies;
    document.body.dataset.time = cur.time; document.body.dataset.wx = wx;
    resetParticles();
    leaves(rainLevel ? 2 : Math.min(12, 4 + Math.round((real.wind || 8) / 5)));
    renderChip();
    Sound.update();
  }

  function renderChip() {
    var chip = $("wxChip"); if (!chip) return;
    var t = real.temp != null && !preview.wx ? " · " + real.temp + "°" : "";
    var icon = (cur.time === "night" || cur.time === "dusk") && (cur.wx === "clear" || cur.wx === "partly") ? "🌙" : WX_ICON[cur.wx];
    chip.innerHTML = '<span aria-hidden="true">' + icon + "</span><span>" + (preview.time || preview.wx ? "معاينة · " : "الرياض" + t + " · ") + WX_NAMES[cur.wx] + " · " + TIME_NAMES[cur.time] + "</span>";
  }

  function buildClouds() {
    cloudBox = $("clouds"); if (!cloudBox) return;
    var h = "";
    for (var i = 0; i < 11; i++) {
      var w = 380 + Math.random() * 520, y = -40 + Math.random() * 360;
      h += '<img class="cloud" src="scene/cloud' + (1 + (i % 3)) + '.webp" alt="" style="width:' + w.toFixed(0) + "px;top:" + y.toFixed(0) + "px;opacity:0;animation-duration:" + (140 + Math.random() * 140).toFixed(0) + "s;animation-delay:-" + (Math.random() * 280).toFixed(0) + 's">';
    }
    cloudBox.innerHTML = h;
    clouds = Array.prototype.map.call(cloudBox.querySelectorAll(".cloud"), function (el) { return { el: el }; });
  }
  function buildStars() {
    var s = $("stars"); if (!s) return;
    var h = "";
    for (var i = 0; i < 90; i++) {
      var x = Math.random() * 3600, y = Math.random() * 520, r = Math.random() < 0.15 ? 2.4 : 1.4;
      h += '<i style="left:' + x.toFixed(0) + "px;top:" + y.toFixed(0) + "px;width:" + r + "px;height:" + r + "px;animation-delay:-" + (Math.random() * 4).toFixed(1) + 's"></i>';
    }
    s.innerHTML = h;
  }
  function leaves(n) {
    var box = $("leaves"); if (!box || reduced) return;
    if (box.childElementCount === n) return;
    var colors = ["#7fae4c", "#a9c45a", "#d9a63e", "#5f8f3a"], h = "";
    for (var i = 0; i < n; i++) {
      h += '<svg class="leaf" viewBox="0 0 24 24" style="left:' + (3 + Math.random() * 94).toFixed(1) + "%;animation-duration:" + (12 + Math.random() * 14).toFixed(1) + "s;animation-delay:-" + (Math.random() * 20).toFixed(1) + 's"><path d="M5 19c0-8 5.5-13 15-14-1 9.5-6 15-14 15z" fill="' + colors[i % 4] + '" opacity=".9"/><path d="M5 19 14 10" stroke="#3d5a1f" stroke-width="1.2" fill="none"/></svg>';
    }
    box.innerHTML = h;
  }

  /* ---------- birds & butterflies (world space) ---------- */
  var BIRD = '<svg viewBox="0 0 40 20"><path class="w" d="M0 8 Q10 0 20 10 Q30 0 40 8 Q30 4 20 14 Q10 4 0 8z"/></svg>';
  function flyFlock() {
    if (!active || !fauna || rainLevel > 0.5 || cur.time === "night") return;
    var n = 2 + Math.floor(Math.random() * 5), ltr = Math.random() < 0.5, y = 60 + Math.random() * 360, dur = 22 + Math.random() * 18;
    var g = document.createElement("div");
    g.className = "flock";
    g.style.top = y + "px";
    g.style.animation = (ltr ? "flyR " : "flyL ") + dur + "s linear forwards";
    var h = "";
    for (var i = 0; i < n; i++) {
      var s = 0.7 + Math.random() * 0.6;
      h += '<span class="bird" style="left:' + (i * 46 * (ltr ? -1 : 1) + Math.random() * 20).toFixed(0) + "px;top:" + (Math.abs(i - n / 2) * 18 + Math.random() * 10).toFixed(0) + "px;transform:scale(" + s.toFixed(2) + (ltr ? ",1" : ",1") + ");animation-delay:-" + Math.random().toFixed(2) + 's">' + BIRD + "</span>";
    }
    g.innerHTML = h;
    fauna.appendChild(g);
    setTimeout(function () { g.remove(); }, dur * 1000 + 500);
    Sound.flutter();
  }
  var flies = [];
  var BFLY_COLORS = [["#f2a33a", "#7a3b0c"], ["#f4f1e8", "#5d5a4c"], ["#7cc4f0", "#1f4f78"], ["#f37ca2", "#7a1d3e"]];
  function buildButterflies() {
    if (!fauna) return;
    for (var i = 0; i < 4; i++) {
      var c = BFLY_COLORS[i % 4], el = document.createElement("span");
      el.className = "bfly";
      el.innerHTML = '<svg viewBox="0 0 30 24"><g class="wl"><path d="M15 12 C8 0 0 2 2 9 C3 13 9 14 15 12z" fill="' + c[0] + '"/><path d="M15 13 C9 16 4 21 8 23 C11 24 14 18 15 13z" fill="' + c[0] + '"/></g><g class="wr"><path d="M15 12 C22 0 30 2 28 9 C27 13 21 14 15 12z" fill="' + c[0] + '"/><path d="M15 13 C21 16 26 21 22 23 C19 24 16 18 15 13z" fill="' + c[0] + '"/></g><path d="M15 7v12" stroke="' + c[1] + '" stroke-width="1.6" stroke-linecap="round"/></svg>';
      fauna.appendChild(el);
      flies.push({ el: el, x: 1000 + Math.random() * 1600, y: 860 + Math.random() * 170, tx: 0, ty: 0, t: 0 });
    }
  }
  function moveButterflies(dt) {
    var show = !rainLevel && cur.time !== "night" && cur.time !== "dusk" && cur.wx !== "dust";
    flies.forEach(function (b) {
      b.el.style.opacity = show ? 1 : 0;
      if (!show) return;
      b.t -= dt;
      if (b.t <= 0) { b.tx = Math.max(150, Math.min(3450, b.x + (Math.random() - 0.5) * 500)); b.ty = 820 + Math.random() * 230; b.t = 2 + Math.random() * 3; }
      b.x += (b.tx - b.x) * Math.min(1, dt * 0.6) + Math.sin(performance.now() / 300 + b.ty) * 0.6;
      b.y += (b.ty - b.y) * Math.min(1, dt * 0.6) + Math.cos(performance.now() / 230 + b.tx) * 0.8;
      b.el.style.transform = "translate3d(" + b.x.toFixed(1) + "px," + b.y.toFixed(1) + "px,0) scaleX(" + (b.tx < b.x ? 1 : -1) + ")";
    });
  }

  /* ---------- screen-space particles: fireflies, rain, dust, lightning ---------- */
  function sizeFx() {
    if (!fx) return;
    var r = fx.parentNode.getBoundingClientRect();
    fx.width = Math.max(1, r.width * dpr); fx.height = Math.max(1, r.height * dpr);
  }
  function resetParticles() {
    particles = [];
    var n = rainLevel ? Math.round(70 + 230 * rainLevel) : dustLevel ? 60 : fliesN;
    for (var i = 0; i < n; i++) particles.push(newParticle(true));
  }
  function newParticle(scatter) {
    if (rainLevel) return { x: Math.random() * 1.2 - 0.1, y: scatter ? Math.random() : -0.05, v: 0.9 + Math.random() * 0.7, l: 10 + Math.random() * 16 };
    if (dustLevel) return { x: scatter ? Math.random() : -0.05, y: Math.random(), v: 0.05 + Math.random() * 0.12, r: 0.6 + Math.random() * 1.6 };
    return { x: Math.random(), y: 0.2 + Math.random() * 0.8, r: 1 + Math.random() * 2.2, vx: (Math.random() - 0.5) * 0.00025, vy: -0.00006 - Math.random() * 0.0002, ph: Math.random() * 6.28 };
  }
  var last = performance.now();
  function frame(t) {
    var dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (active && !document.hidden && fx) {
      var w = fx.width, h = fx.height, night = cur.time === "night" || cur.time === "dusk";
      fctx.clearRect(0, 0, w, h);
      if (rainLevel) {
        fctx.strokeStyle = night ? "rgba(170,190,220,.35)" : "rgba(215,225,240,.5)";
        fctx.lineWidth = 1.1 * dpr; fctx.beginPath();
        particles.forEach(function (p) {
          p.y += p.v * dt * 1.4; p.x -= 0.12 * dt;
          if (p.y > 1.05) { var q = newParticle(false); p.x = q.x; p.y = q.y; }
          var x = p.x * w, y = p.y * h;
          fctx.moveTo(x, y); fctx.lineTo(x - p.l * 0.18 * dpr, y + p.l * dpr);
        });
        fctx.stroke();
        if (cur.wx === "storm") {
          if (t > nextBolt) { flash = 1; nextBolt = t + 6000 + Math.random() * 14000; Sound.thunder(0.6 + Math.random() * 1.8); }
          if (flash > 0) { fctx.fillStyle = "rgba(235,240,255," + (flash * 0.55).toFixed(3) + ")"; fctx.fillRect(0, 0, w, h); flash -= dt * (flash > 0.6 ? 6 : 2.2); }
        }
      } else if (dustLevel) {
        fctx.fillStyle = cur.wx === "dust" ? "rgba(214,170,110,.55)" : "rgba(240,240,245,.35)";
        particles.forEach(function (p) {
          p.x += p.v * dt; p.y += Math.sin(t / 900 + p.x * 20) * 0.0006;
          if (p.x > 1.05) { p.x = -0.05; p.y = Math.random(); }
          fctx.beginPath(); fctx.arc(p.x * w, p.y * h, p.r * dpr, 0, 6.283); fctx.fill();
        });
      } else {
        particles.forEach(function (m) {
          m.x += m.vx + Math.sin(t / 1800 + m.ph) * 0.00015; m.y += m.vy;
          if (m.y < 0.05) { m.y = 1; m.x = Math.random(); }
          var a = (night ? 0.5 : 0.3) + (night ? 0.5 : 0.4) * Math.sin(t / (night ? 420 : 600) + m.ph);
          var rad = m.r * (night ? 4 : 5) * dpr;
          var gr = fctx.createRadialGradient(m.x * w, m.y * h, 0, m.x * w, m.y * h, rad);
          gr.addColorStop(0, night ? "rgba(214,255,140," + Math.max(0, a) + ")" : "rgba(255,236,170," + Math.max(0, a) + ")");
          gr.addColorStop(1, "rgba(255,220,120,0)");
          fctx.fillStyle = gr; fctx.beginPath(); fctx.arc(m.x * w, m.y * h, rad, 0, 6.283); fctx.fill();
        });
      }
      moveButterflies(dt);
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Sound (Web Audio, synthesized) ---------- */
  var Sound = (function () {
    var ctx = null, master, noiseBuf, wind, windGain, rain, rainGain, timers = [], on = true, started = false;
    try { on = localStorage.getItem(SOUND_KEY) !== "0"; } catch (e) {}
    function noise() {
      var b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = b.getChannelData(0), last = 0;
      for (var i = 0; i < d.length; i++) { var wn = Math.random() * 2 - 1; last = (last + 0.02 * wn) / 1.02; d[i] = wn * 0.6 + last * 3; }
      return b;
    }
    function loop(filterType, freq, q) {
      var s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      var f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; if (q) f.Q.value = q;
      var g = ctx.createGain(); g.gain.value = 0;
      s.connect(f); f.connect(g); g.connect(master); s.start();
      return { src: s, f: f, g: g };
    }
    function pan(node, p) {
      if (!ctx.createStereoPanner) { node.connect(master); return; }
      var pn = ctx.createStereoPanner(); pn.pan.value = p; node.connect(pn); pn.connect(master);
    }
    function tone(t, f0, f1, dur, vol, p, type) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); pan(g, p); o.start(t); o.stop(t + dur + 0.02);
    }
    function bird() {
      var t = ctx.currentTime + 0.05, p = Math.random() * 1.6 - 0.8, v = 0.025 + Math.random() * 0.035, k = Math.random();
      if (k < 0.3) { // tweets
        var n = 3 + (Math.random() * 4 | 0), base = 2600 + Math.random() * 1400;
        for (var i = 0; i < n; i++) tone(t + i * (0.1 + Math.random() * 0.05), base, base * 1.45, 0.07, v, p);
      } else if (k < 0.55) { // trill
        var o = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain(), d = 0.35 + Math.random() * 0.5;
        o.frequency.value = 3200 + Math.random() * 1200; m.frequency.value = 28 + Math.random() * 20; mg.gain.value = 500;
        m.connect(mg); mg.connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.8, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); pan(g, p); o.start(t); m.start(t); o.stop(t + d); m.stop(t + d);
      } else if (k < 0.8) { // whistle phrase
        var a = 1700 + Math.random() * 900;
        tone(t, a, a * 1.3, 0.22, v, p); tone(t + 0.28, a * 1.3, a * 0.9, 0.3, v, p);
        if (Math.random() < 0.5) tone(t + 0.66, a, a * 1.25, 0.18, v * 0.8, p);
      } else { // descending sparrow series
        for (var j = 0; j < 5; j++) tone(t + j * 0.075, 4300 - j * 260, 3800 - j * 260, 0.05, v * 0.9, p);
      }
    }
    function dove() { // laughing dove, common in Riyadh
      var t = ctx.currentTime + 0.05, p = Math.random() * 1.2 - 0.6, v = 0.05;
      [[0, 0.16, 560], [0.22, 0.16, 590], [0.48, 0.34, 620], [0.9, 0.18, 560], [1.14, 0.22, 520]].forEach(function (n) {
        tone(t + n[0], n[2], n[2] * 0.93, n[1], v, p, "sine");
      });
    }
    function crickets() {
      var t = ctx.currentTime + 0.05, p = Math.random() * 1.6 - 0.8, f = 4300 + Math.random() * 500;
      for (var r = 0; r < 4; r++) for (var i = 0; i < 3; i++) tone(t + r * 0.42 + i * 0.045, f, f, 0.03, 0.012, p, "sine");
    }
    function owl() {
      var t = ctx.currentTime + 0.05, p = Math.random() * 1.2 - 0.6;
      tone(t, 390, 350, 0.45, 0.05, p); tone(t + 0.7, 380, 340, 0.6, 0.05, p);
    }
    function thunder(delay) {
      if (!ctx || !on) return;
      var t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuf; f.type = "lowpass"; f.frequency.value = 160 + Math.random() * 120;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 4 + Math.random() * 2);
      s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + 6.5);
    }
    function flutter() {
      if (!ctx || !on || Math.random() < 0.5) return;
      var t = ctx.currentTime + 0.05;
      for (var i = 0; i < 6; i++) {
        var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = noiseBuf; f.type = "bandpass"; f.frequency.value = 900; f.Q.value = 1.2;
        g.gain.setValueAtTime(0.0001, t + i * 0.07); g.gain.exponentialRampToValueAtTime(0.02, t + i * 0.07 + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.07 + 0.06);
        s.connect(f); f.connect(g); g.connect(master); s.start(t + i * 0.07, Math.random()); s.stop(t + i * 0.07 + 0.08);
      }
    }
    function every(fn, min, max, cond) {
      var id = { stop: false };
      (function next() {
        if (id.stop) return;
        setTimeout(function () { if (!id.stop && ctx && ctx.state === "running" && active && cond()) fn(); next(); }, (min + Math.random() * (max - min)) * 1000);
      })();
      timers.push(id);
    }
    function isDay() { return cur.time !== "night" && cur.time !== "dusk"; }
    function start() {
      if (started || !on) return;
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC(); started = true;
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      noiseBuf = noise();
      wind = loop("lowpass", 420); rain = loop("bandpass", 2600, 0.4);
      var leavesN = loop("bandpass", 3200, 0.8);
      // slow gusts
      (function gust() {
        if (!ctx) return;
        var w = Math.min(1, (real.wind || 8) / 30), base = cur.wx === "storm" ? 0.16 : cur.wx === "dust" ? 0.12 : 0.025 + w * 0.05;
        wind.g.gain.setTargetAtTime(base * (0.5 + Math.random()), ctx.currentTime, 1.5);
        leavesN.g.gain.setTargetAtTime(rainLevel ? 0 : base * 0.25 * Math.random(), ctx.currentTime, 0.8);
        setTimeout(gust, 2500 + Math.random() * 3000);
      })();
      every(bird, 0.7, 4.5, function () { return isDay() && rainLevel < 0.6 && cur.wx !== "dust" && (cur.time === "dawn" || cur.time === "morning" || Math.random() < 0.6); });
      every(dove, 9, 28, function () { return isDay() && !rainLevel; });
      every(crickets, 1.2, 3, function () { return !isDay() && rainLevel < 0.5; });
      every(owl, 18, 45, function () { return cur.time === "night" && !rainLevel; });
      update();
      document.addEventListener("visibilitychange", function () { if (!ctx) return; if (document.hidden) ctx.suspend(); else if (on) ctx.resume(); });
    }
    function update() {
      if (rain && ctx) rain.g.gain.setTargetAtTime(rainLevel * 0.35, ctx.currentTime, 1.2);
      var b = $("soundBtn"); if (b) { b.classList.toggle("on", on); b.innerHTML = '<svg class="ico"><use href="#i-' + (on ? "sound" : "mute") + '"/></svg>'; b.setAttribute("aria-label", on ? "كتم أصوات الغابة" : "تشغيل أصوات الغابة"); }
    }
    function toggle() {
      on = !on;
      try { localStorage.setItem(SOUND_KEY, on ? "1" : "0"); } catch (e) {}
      if (on) { if (!started) start(); else ctx.resume(); } else if (ctx) ctx.suspend();
      update();
      return on;
    }
    return { start: start, update: update, toggle: toggle, thunder: thunder, flutter: flutter, isOn: function () { return on; } };
  })();

  /* ---------- preview picker ---------- */
  function openPicker() {
    var card = $("pinCard"), modal = $("pinModal");
    function chips(map, sel, attr) {
      return Object.keys(map).map(function (k) { return '<button type="button" class="chip' + (sel === k ? " on" : "") + '" data-' + attr + '="' + k + '">' + (attr === "wx" ? WX_ICON[k] + " " : "") + map[k] + "</button>"; }).join("");
    }
    function draw() {
      card.innerHTML = '<h3 id="pinTitle">أجواء الغابة</h3><p>تتبع الغابة الوقت والطقس الحقيقيين في الرياض الآن' + (real.ok ? " (" + WX_NAMES[real.wx] + (real.temp != null ? "، " + real.temp + "°" : "") + ")" : "") + '. جرّب أي جو هنا:</p>' +
        '<div class="k" style="font-weight:800;text-align:start">الوقت</div><div class="chips" style="flex-wrap:wrap">' + chips(TIME_NAMES, preview.time, "time") + "</div>" +
        '<div class="k" style="font-weight:800;text-align:start">الطقس</div><div class="chips" style="flex-wrap:wrap">' + chips(WX_NAMES, preview.wx, "wx") + "</div>" +
        '<p style="margin:10px 0 0;font-size:.78rem">بيانات الطقس من <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0) · الأصوات مولَّدة داخل الجهاز.</p>' +
        '<div class="row"><button type="button" class="btn green" id="wxReal">الجو الحقيقي الآن</button><button type="button" class="btn" id="wxClose">إغلاق</button></div>';
    }
    draw(); modal.classList.add("show");
    card.onclick = function (e) {
      var b = e.target.closest("[data-time],[data-wx]");
      if (b) { if (b.dataset.time) preview.time = b.dataset.time; else preview.wx = b.dataset.wx; apply(); draw(); return; }
      if (e.target.closest("#wxReal")) { preview.time = preview.wx = null; apply(); modal.classList.remove("show"); card.onclick = null; }
      else if (e.target.closest("#wxClose")) { modal.classList.remove("show"); card.onclick = null; }
    };
  }

  /* ---------- boot ---------- */
  function init() {
    fauna = $("fauna"); fx = $("sparkles"); fctx = fx && fx.getContext("2d");
    buildClouds(); buildStars();
    if (!reduced) buildButterflies();
    sizeFx(); apply(); fetchWeather();
    setInterval(apply, 60000);
    setInterval(fetchWeather, 15 * 60000);
    if (!reduced) { requestAnimationFrame(frame); (function birds() { flyFlock(); setTimeout(birds, 7000 + Math.random() * 14000); })(); }
    window.addEventListener("resize", sizeFx);
    var chip = $("wxChip"); if (chip) chip.onclick = openPicker;
    var sb = $("soundBtn"); if (sb) sb.onclick = function () { toast(Sound.toggle() ? "🔊 أصوات الغابة تعمل" : "🔇 تم كتم الأصوات"); };
    Sound.update();
    // browsers allow sound only after the first touch
    var first = function () {
      window.removeEventListener("pointerdown", first, true);
      if (Sound.isOn()) { Sound.start(); toast("🔊 أصوات الغابة تعمل — زر السمّاعة في الأعلى يكتمها", 3200); }
    };
    window.addEventListener("pointerdown", first, true);
  }
  function toast(m, ms) { if (window.TreeToast) window.TreeToast(m, ms); }

  window.Ambience = {
    init: init,
    resize: sizeFx,
    setActive: function (v) { active = v; }
  };
})();
