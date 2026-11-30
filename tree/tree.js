/* Family tree — tree.albushra.app
   Data: Supabase (project fazat-dam, tables tree_*). Reads are public; every
   write goes through a PIN-checked RPC (see supabase/schema.sql). */
"use strict";
(function () {
  var SB_URL = "https://vptpkjlxgrwzajrcyxfn.supabase.co";
  var SB_KEY = "sb_publishable_NBuP5FEB426TS4OlKRWycw_RnLi52X4";
  var CACHE_KEY = "tree.cache.v1";
  var PIN_KEY = "tree.pin";
  var WORLD_W = 1600, WORLD_H = 1080;
  var MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  var KIND_NAMES = { root: "الجذور", center: "الجذع", branch: "الأغصان", fruit: "الثمار" };
  var KIND_ONE = { root: "جذر", center: "الجذع", branch: "غصن", fruit: "ثمرة" };

  var $ = function (id) { return document.getElementById(id); };
  var people = [], byId = {}, photoCounts = {};
  var online = true, editing = false, pin = null;
  var currentId = null, album = [], lbIndex = 0;

  /* ================= Helpers ================= */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function ico(name, cls) { return '<svg class="ico' + (cls ? " " + cls : "") + '"><use href="#i-' + name + '"/></svg>'; }
  function initialOf(p) { return ((p.short || p.name || "؟").trim().charAt(0)) || "؟"; }
  function shortName(p) { return p.short || p.name || "؟"; }
  function female(p) { return p.gender === "f"; }
  function rahma(p) { return female(p) ? "رحمها الله" : "رحمه الله"; }
  function avatar(p, size) {
    var s = size ? ' style="--s:' + size + 'px"' : "";
    var inner = p.photo ? '<img src="' + esc(p.photo) + '" alt="" loading="lazy">' : "<i>" + esc(initialOf(p)) + "</i>";
    return '<span class="av' + (p.status === "dead" ? " dead" : "") + '"' + s + "><span>" + inner + "</span></span>";
  }
  var toastTimer;
  function toast(msg, ms) {
    var t = $("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove("show"); }, ms || 2800);
  }
  function saveCache() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), people: people, photoCounts: photoCounts })); } catch (e) {
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), people: people.map(function (p) { var q = Object.assign({}, p); delete q.photo; return q; }) })); } catch (e2) { /* storage full or blocked */ }
    }
  }
  function loadCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (e) { return null; } }

  /* ================= Supabase ================= */
  function sb(path, opts) {
    opts = opts || {};
    var headers = { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY };
    if (opts.body) headers["Content-Type"] = "application/json";
    return fetch(SB_URL + path, { method: opts.method || "GET", headers: headers, body: opts.body ? JSON.stringify(opts.body) : undefined })
      .then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error(t || r.status); });
        return r.json();
      });
  }
  function rpc(fn, args) {
    return sb("/rest/v1/rpc/" + fn, { method: "POST", body: Object.assign({ p_pin: pin }, args || {}) }).then(function (res) {
      if (res && res.ok === false) {
        if (res.error === "pin") { setEditing(false); pin = null; try { sessionStorage.removeItem(PIN_KEY); } catch (e) {} }
        var err = new Error(res.error || "failed"); err.code = res.error; throw err;
      }
      return res;
    });
  }
  function failMsg(e) {
    if (e && e.code === "pin") return "رمز التعديل غير صحيح أو انتهت صلاحيته — افتح القفل من جديد";
    return "تعذّر الحفظ — تحقّق من الإنترنت وحاول مرة أخرى";
  }
  function fromRow(r) {
    var p = Object.assign({}, r.data || {});
    p.id = r.id; p.photo = r.photo || null; p.sort = r.sort;
    p.parents = Array.isArray(p.parents) ? p.parents : [];
    return p;
  }
  function toData(p) {
    var d = Object.assign({}, p);
    delete d.id; delete d.photo; delete d.sort;
    return d;
  }
  function setPeople(list) {
    people = list.slice().sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
    byId = {}; people.forEach(function (p) { byId[p.id] = p; });
  }
  function loadAll() {
    return Promise.all([
      sb("/rest/v1/tree_people?select=id,data,photo,sort&order=sort.asc"),
      sb("/rest/v1/tree_photos?select=person_id").catch(function () { return []; })
    ]).then(function (res) {
      online = true;
      setPeople(res[0].map(fromRow));
      photoCounts = {};
      res[1].forEach(function (r) { photoCounts[r.person_id] = (photoCounts[r.person_id] || 0) + 1; });
      saveCache(); renderAll();
      $("netBar").classList.remove("show");
    }).catch(function () {
      online = false;
      if (!people.length) { setPeople((window.TREE_SEED || []).map(function (p, i) { return Object.assign({ sort: i, parents: [] }, p); })); renderAll(); }
      $("netBar").textContent = "تعذّر الاتصال — تُعرض آخر نسخة محفوظة، والتعديل غير متاح الآن.";
      $("netBar").classList.add("show");
    });
  }

  /* ================= Dates & events ================= */
  function today0() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function validDM(x) { return x && x.d >= 1 && x.d <= 31 && x.m >= 1 && x.m <= 12; }
  function fmtDate(x) {
    if (!validDM(x)) return "";
    return x.d + " " + MONTHS[x.m - 1] + (x.y ? " " + x.y : "");
  }
  function nextOcc(x) {
    var t = today0(), y = t.getFullYear();
    var d = new Date(y, x.m - 1, x.d);
    if (d < t) d = new Date(y + 1, x.m - 1, x.d);
    return d;
  }
  function daysUntil(x) { return Math.round((nextOcc(x) - today0()) / 86400000); }
  function whenText(n) { return n === 0 ? "اليوم" : n === 1 ? "غدًا" : n === 2 ? "بعد غد" : "بعد " + n + " " + (n <= 10 ? "أيام" : "يومًا"); }
  function yearsWord(n) { return n === 1 ? "سنة" : n === 2 ? "سنتان" : n <= 10 ? n + " سنوات" : n + " سنة"; }
  function ageNow(b) {
    if (!b || !b.y) return null;
    var t = today0(), a = t.getFullYear() - b.y;
    if (t.getMonth() + 1 < b.m || (t.getMonth() + 1 === b.m && t.getDate() < b.d)) a--;
    return a >= 0 ? a : null;
  }
  function events() {
    var out = [];
    people.forEach(function (p) {
      if (validDM(p.birth) && p.status !== "dead") {
        var n = daysUntil(p.birth), occ = nextOcc(p.birth);
        out.push({ type: "birth", p: p, date: p.birth, days: n, occ: occ, turning: p.birth.y ? occ.getFullYear() - p.birth.y : null });
      }
      if (p.status === "dead" && validDM(p.death)) {
        var n2 = daysUntil(p.death), occ2 = nextOcc(p.death);
        out.push({ type: "death", p: p, date: p.death, days: n2, occ: occ2, years: p.death.y ? occ2.getFullYear() - p.death.y : null });
      }
      if (p.status === "dead" && validDM(p.birth)) {
        var n3 = daysUntil(p.birth), occ3 = nextOcc(p.birth);
        out.push({ type: "bornMemory", p: p, date: p.birth, days: n3, occ: occ3 });
      }
    });
    return out.sort(function (a, b) { return a.days - b.days; });
  }
  function evTitle(e) {
    var nm = shortName(e.p);
    if (e.type === "birth") return "🎂 عيد ميلاد " + nm;
    if (e.type === "death") return "🕊 ذكرى وفاة " + nm;
    return "🌿 ذكرى ميلاد " + nm;
  }
  function evDetail(e) {
    var s = fmtDate({ d: e.date.d, m: e.date.m });
    if (e.type === "birth" && e.turning) s += " · " + (e.days === 0 ? (female(e.p) ? "تُكمل " : "يُكمل ") : (female(e.p) ? "ستُكمل " : "سيُكمل ")) + yearsWord(e.turning);
    if (e.type === "death") s += (e.years ? " · الذكرى " + e.years : "") + " · " + rahma(e.p);
    if (e.type === "bornMemory") s += " · " + rahma(e.p);
    return s;
  }

  /* ================= Calendar (Google link + .ics) ================= */
  function ymd(d) { return d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0"); }
  function gcalUrl(e) {
    var start = e.occ, end = new Date(start.getTime() + 86400000);
    var q = new URLSearchParams({ action: "TEMPLATE", text: evTitle(e), dates: ymd(start) + "/" + ymd(end), details: evDetail(e) + "\nhttps://tree.albushra.app/?p=" + e.p.id, recur: "RRULE:FREQ=YEARLY" });
    return "https://calendar.google.com/calendar/render?" + q.toString();
  }
  function icsEscape(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
  function icsFor(list) {
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Albushra Technology//Family Tree//AR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:مناسبات العائلة"];
    list.forEach(function (e) {
      var end = new Date(e.occ.getTime() + 86400000);
      L.push("BEGIN:VEVENT", "UID:" + e.type + "-" + e.p.id + "@tree.albushra.app", "DTSTAMP:" + stamp,
        "DTSTART;VALUE=DATE:" + ymd(e.occ), "DTEND;VALUE=DATE:" + ymd(end), "RRULE:FREQ=YEARLY",
        "SUMMARY:" + icsEscape(evTitle(e)), "DESCRIPTION:" + icsEscape(evDetail(e)), "URL:https://tree.albushra.app/?p=" + e.p.id,
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEscape(evTitle(e)), "TRIGGER:-PT15H", "END:VALARM",
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEscape(evTitle(e)), "TRIGGER:PT9H", "END:VALARM",
        "END:VEVENT");
    });
    L.push("END:VCALENDAR");
    return L.join("\r\n");
  }
  function download(name, text, type) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ================= Relations ================= */
  function childrenOf(id) { return people.filter(function (p) { return p.parents.indexOf(id) > -1; }); }
  function siblingsOf(p) {
    if (!p.parents.length) return [];
    return people.filter(function (q) { return q.id !== p.id && q.parents.some(function (x) { return p.parents.indexOf(x) > -1; }); });
  }
  function spouseOf(p) {
    if (p.spouseId && byId[p.spouseId]) return byId[p.spouseId];
    return people.find(function (q) { return q.spouseId === p.id; }) || null;
  }
  function lineage(id) {
    var set = {}; set[id] = 1;
    (function up(x) { (byId[x] ? byId[x].parents : []).forEach(function (pid) { if (!set[pid] && byId[pid]) { set[pid] = 1; up(pid); } }); })(id);
    (function down(x) { childrenOf(x).forEach(function (c) { if (!set[c.id]) { set[c.id] = 1; down(c.id); } }); })(id);
    var sp = byId[id] && spouseOf(byId[id]); if (sp) set[sp.id] = 1;
    return set;
  }

  /* ================= Tree rendering ================= */
  var nodesEl = $("nodes"), linkLayer = $("linkLayer");
  function px(p) { return { x: (p.x || 50) / 100 * WORLD_W, y: (p.y || 50) / 100 * WORLD_H }; }
  function renderNodes() {
    var todays = {};
    events().forEach(function (e) { if (e.days === 0) todays[e.p.id] = e.type === "birth" ? "🎂" : "🕯️"; });
    nodesEl.innerHTML = "";
    people.forEach(function (p) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "node " + (p.kind || "fruit") + (p.status === "dead" ? " dead" : "") + (todays[p.id] ? " today" : "");
      var c = px(p);
      b.style.left = c.x + "px"; b.style.top = c.y + "px";
      b.dataset.id = p.id;
      b.setAttribute("aria-label", p.name + (p.status === "dead" ? "، " + rahma(p) : ""));
      var face = p.photo ? '<img src="' + esc(p.photo) + '" alt="" draggable="false">' : '<span class="ini">' + esc(initialOf(p)) + "</span>";
      var spouseTxt = !p.spouseId && p.spouse && p.kind === "branch" ? '<span class="sp">💍 ' + esc(p.spouse) + "</span>" : "";
      b.innerHTML = '<span class="ring"><span class="face">' + face + "</span>" +
        (p.status === "dead" ? '<span class="dove">' + ico("dove") + "</span>" : "") +
        (todays[p.id] ? '<span class="badge-ev">' + todays[p.id] + "</span>" : "") +
        '</span><span class="nm">' + esc(shortName(p)) + "</span>" + spouseTxt;
      nodesEl.appendChild(b);
    });
    renderLinks();
    applyHighlight();
  }
  function renderLinks() {
    var h = "", drawnSp = {};
    people.forEach(function (p) {
      var sp = p.spouseId && byId[p.spouseId];
      if (sp && !drawnSp[sp.id + "|" + p.id]) {
        drawnSp[p.id + "|" + sp.id] = 1;
        var a = px(p), b = px(sp);
        h += '<g data-a="' + esc(p.id) + '" data-b="' + esc(sp.id) + '" class="spl"><path class="sp" d="M' + a.x + "," + a.y + " L" + b.x + "," + b.y + '"/>' +
          '<use href="#i-heart" x="' + ((a.x + b.x) / 2 - 15) + '" y="' + ((a.y + b.y) / 2 - 15) + '" width="30" height="30" style="fill:#ffcf5a;stroke:#7a4d10;stroke-width:1.4"/></g>';
      }
    });
    people.forEach(function (p) {
      var ps = p.parents.map(function (id) { return byId[id]; }).filter(Boolean);
      if (!ps.length) return;
      var from;
      if (ps.length >= 2) { var a = px(ps[0]), b = px(ps[1]); from = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
      else from = px(ps[0]);
      var to = px(p);
      var my = (from.y + to.y) / 2;
      var d = "M" + from.x.toFixed(1) + "," + from.y.toFixed(1) + " C" + from.x.toFixed(1) + "," + my.toFixed(1) + " " + to.x.toFixed(1) + "," + my.toFixed(1) + " " + to.x.toFixed(1) + "," + to.y.toFixed(1);
      h += '<g data-c="' + esc(p.id) + '" data-p="' + esc(ps.map(function (x) { return x.id; }).join(" ")) + '"><path class="under" d="' + d + '"/><path class="gl" d="' + d + '"/></g>';
    });
    linkLayer.innerHTML = h;
  }
  var hlSet = null;
  function applyHighlight() {
    nodesEl.querySelectorAll(".node").forEach(function (el) {
      var id = el.dataset.id;
      el.classList.toggle("hl", !!hlSet && id === currentId);
      el.classList.toggle("dim", !!hlSet && !hlSet[id]);
    });
    linkLayer.querySelectorAll("g").forEach(function (g) {
      if (!hlSet) { g.classList.remove("dim", "hl"); return; }
      var on = g.dataset.c ? hlSet[g.dataset.c] && g.dataset.p.split(" ").some(function (x) { return hlSet[x]; }) : hlSet[g.dataset.a] && hlSet[g.dataset.b];
      g.classList.toggle("hl", !!on); g.classList.toggle("dim", !on);
    });
  }

  /* ================= Pan / zoom / drag ================= */
  var stage = $("stage"), world = $("world");
  var scale = 0.6, tx = 0, ty = 0;
  function clampView() {
    var r = stage.getBoundingClientRect(), w = WORLD_W * scale, h = WORLD_H * scale, m = 60;
    tx = w + 2 * m < r.width ? (r.width - w) / 2 : Math.min(m, Math.max(r.width - w - m, tx));
    ty = h + 2 * m < r.height ? (r.height - h) / 2 : Math.min(m, Math.max(r.height - h - m, ty));
  }
  function apply(animate) {
    clampView();
    world.style.transition = animate ? "transform .45s cubic-bezier(.2,.8,.2,1)" : "none";
    world.style.transform = "translate3d(" + tx + "px," + ty + "px,0) scale(" + scale + ")";
    $("scaleBadge").textContent = Math.round(scale * 100) + "%";
  }
  function minScale() { var r = stage.getBoundingClientRect(); return Math.min(r.width / WORLD_W, r.height / WORLD_H) * 0.9; }
  function home(animate) {
    var r = stage.getBoundingClientRect();
    if (!r.width) return;
    var contain = Math.min(r.width / WORLD_W, r.height / WORLD_H);
    var cover = Math.max(r.width / WORLD_W, r.height / WORLD_H);
    // Phones (portrait): fill the height so faces stay readable; pan sideways.
    scale = r.width < r.height ? Math.min(cover, 0.75) : contain;
    tx = (r.width - WORLD_W * scale) / 2; ty = (r.height - WORLD_H * scale) / 2;
    apply(animate);
  }
  function zoomAt(cx, cy, f, animate) {
    var ns = Math.min(2.6, Math.max(minScale(), scale * f)), k = ns / scale;
    tx = cx - (cx - tx) * k; ty = cy - (cy - ty) * k; scale = ns; apply(animate);
  }
  function zoomCenter(f) { var r = stage.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f, true); }
  function centerOn(p, minS) {
    var r = stage.getBoundingClientRect(), c = px(p);
    if (minS && scale < minS) scale = minS;
    tx = r.width / 2 - c.x * scale; ty = r.height * 0.42 - c.y * scale; apply(true);
  }
  $("zin").onclick = function () { zoomCenter(1.3); };
  $("zout").onclick = function () { zoomCenter(1 / 1.3); };
  $("zhome").onclick = function () { home(true); };
  stage.addEventListener("wheel", function (e) {
    e.preventDefault();
    var r = stage.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  var pointers = {}, gesture = null, moved = false, lastTap = 0, nodeDrag = null;
  function pts() { return Object.keys(pointers).map(function (k) { return pointers[k]; }); }
  stage.addEventListener("pointerdown", function (e) {
    if (e.target.closest(".stagectl, .fab, .todaybar")) return;
    var nodeEl = e.target.closest(".node");
    if (editing && nodeEl && e.isPrimary) {
      var p = byId[nodeEl.dataset.id];
      nodeDrag = { el: nodeEl, p: p, sx: e.clientX, sy: e.clientY, ox: px(p).x, oy: px(p).y, moved: false };
      return;
    }
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ps = pts();
    if (ps.length === 1) { gesture = { type: "pan", sx: e.clientX, sy: e.clientY, tx: tx, ty: ty }; moved = false; }
    else if (ps.length === 2) {
      var d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      gesture = { type: "pinch", d: d, scale: scale, tx: tx, ty: ty, cx: (ps[0].x + ps[1].x) / 2, cy: (ps[0].y + ps[1].y) / 2 };
      moved = true;
    }
    stage.classList.add("grabbing");
  });
  window.addEventListener("pointermove", function (e) {
    if (nodeDrag) {
      var dx = (e.clientX - nodeDrag.sx) / scale, dy = (e.clientY - nodeDrag.sy) / scale;
      if (!nodeDrag.moved && Math.abs(dx) + Math.abs(dy) < 6 / scale) return;
      nodeDrag.moved = true; nodeDrag.el.classList.add("dragging");
      var nx = Math.min(WORLD_W - 30, Math.max(30, nodeDrag.ox + dx)), ny = Math.min(WORLD_H - 30, Math.max(30, nodeDrag.oy + dy));
      nodeDrag.p.x = +(nx / WORLD_W * 100).toFixed(2); nodeDrag.p.y = +(ny / WORLD_H * 100).toFixed(2);
      nodeDrag.el.style.left = nx + "px"; nodeDrag.el.style.top = ny + "px";
      renderLinks(); applyHighlight();
      return;
    }
    if (!pointers[e.pointerId]) return;
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ps = pts(), r = stage.getBoundingClientRect();
    if (gesture && gesture.type === "pan" && ps.length === 1) {
      var ddx = e.clientX - gesture.sx, ddy = e.clientY - gesture.sy;
      if (Math.abs(ddx) + Math.abs(ddy) > 7) moved = true;
      tx = gesture.tx + ddx; ty = gesture.ty + ddy; apply();
    } else if (gesture && gesture.type === "pinch" && ps.length === 2) {
      var d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      var cx = (ps[0].x + ps[1].x) / 2 - r.left, cy = (ps[0].y + ps[1].y) / 2 - r.top;
      var ns = Math.min(2.6, Math.max(minScale(), gesture.scale * d / gesture.d)), k = ns / gesture.scale;
      var gcx = gesture.cx - r.left, gcy = gesture.cy - r.top;
      tx = cx - (gcx - gesture.tx) * k; ty = cy - (gcy - gesture.ty) * k; scale = ns; apply();
    }
  });
  function endPointer(e) {
    if (nodeDrag) {
      var nd = nodeDrag; nodeDrag = null; nd.el.classList.remove("dragging");
      if (nd.moved) {
        moved = true; setTimeout(function () { moved = false; }, 60);
        savePerson(nd.p, "تم نقل " + shortName(nd.p) + " في الشجرة");
      }
      return;
    }
    delete pointers[e.pointerId];
    var ps = pts();
    if (ps.length === 1) { gesture = { type: "pan", sx: ps[0].x, sy: ps[0].y, tx: tx, ty: ty }; }
    if (!ps.length) {
      gesture = null; stage.classList.remove("grabbing");
      if (!moved && e.type === "pointerup" && !e.target.closest(".node")) {
        var now = Date.now();
        if (hlSet && !$("sheet").classList.contains("show")) { hlSet = null; currentId = null; applyHighlight(); }
        if (now - lastTap < 300) { var r = stage.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 1.6, true); lastTap = 0; }
        else lastTap = now;
      }
      setTimeout(function () { moved = false; }, 60);
    }
  }
  window.addEventListener("pointerup", endPointer);
  window.addEventListener("pointercancel", endPointer);
  nodesEl.addEventListener("click", function (e) {
    var el = e.target.closest(".node");
    if (!el || moved) return;
    openPerson(el.dataset.id);
  });
  window.addEventListener("resize", function () { apply(); sizeSparkles(); });

  /* ================= Ambient effects ================= */
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var cv = $("sparkles"), ctx = cv.getContext("2d"), motes = [], dpr = Math.min(1.5, window.devicePixelRatio || 1);
  function sizeSparkles() {
    var r = stage.getBoundingClientRect();
    cv.width = Math.max(1, r.width * dpr); cv.height = Math.max(1, r.height * dpr);
  }
  function initMotes() {
    motes = [];
    for (var i = 0; i < 26; i++) motes.push({ x: Math.random(), y: 0.25 + Math.random() * 0.75, r: 1 + Math.random() * 2.2, vx: (Math.random() - 0.5) * 0.00025, vy: -0.0001 - Math.random() * 0.00025, ph: Math.random() * 6.28 });
  }
  function tick(t) {
    if (!document.hidden && $("view-tree").classList.contains("on")) {
      var w = cv.width, h = cv.height;
      ctx.clearRect(0, 0, w, h);
      motes.forEach(function (m) {
        m.x += m.vx + Math.sin(t / 1800 + m.ph) * 0.00015; m.y += m.vy;
        if (m.y < 0.05) { m.y = 1; m.x = Math.random(); }
        var a = 0.35 + 0.45 * Math.sin(t / 600 + m.ph);
        var g = ctx.createRadialGradient(m.x * w, m.y * h, 0, m.x * w, m.y * h, m.r * 5 * dpr);
        g.addColorStop(0, "rgba(255,236,170," + Math.max(0, a) + ")"); g.addColorStop(1, "rgba(255,220,120,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x * w, m.y * h, m.r * 5 * dpr, 0, 6.283); ctx.fill();
      });
    }
    requestAnimationFrame(tick);
  }
  function initLeaves() {
    var box = $("leaves"), colors = ["#7fae4c", "#a9c45a", "#d9a63e", "#5f8f3a"], h = "";
    for (var i = 0; i < 7; i++) {
      h += '<svg class="leaf" viewBox="0 0 24 24" style="left:' + (5 + Math.random() * 90).toFixed(1) + "%;animation-duration:" + (14 + Math.random() * 12).toFixed(1) + "s;animation-delay:-" + (Math.random() * 20).toFixed(1) + 's"><path d="M5 19c0-8 5.5-13 15-14-1 9.5-6 15-14 15z" fill="' + colors[i % 4] + '" opacity=".9"/><path d="M5 19 14 10" stroke="#3d5a1f" stroke-width="1.2" fill="none"/></svg>';
    }
    box.innerHTML = h;
  }

  /* ================= Views ================= */
  var currentView = "tree";
  function showView(v) {
    currentView = v;
    document.querySelectorAll(".view").forEach(function (s) { s.classList.toggle("on", s.id === "view-" + v); });
    document.querySelectorAll(".tabs button").forEach(function (b) { b.classList.toggle("on", b.dataset.view === v); });
    if (v === "tree") { sizeSparkles(); apply(); }
  }
  document.querySelectorAll(".tabs button").forEach(function (b) { b.onclick = function () { showView(b.dataset.view); }; });

  function renderAll() {
    renderNodes(); renderEvents(); renderPeople(); renderToday();
    $("subtitle").textContent = "البشري وعثمان · " + people.length + " فردًا";
    if (currentId && byId[currentId] && $("sheet").classList.contains("show") && !formOpen) renderSheet();
  }
  function renderToday() {
    var t = events().filter(function (e) { return e.days === 0; });
    var bar = $("todayBar"), dot = $("evDot");
    var soon = events().filter(function (e) { return e.days <= 7; }).length;
    dot.textContent = soon; dot.classList.toggle("show", soon > 0);
    if (!t.length) { bar.classList.remove("show"); return; }
    bar.innerHTML = "<span>" + esc(t.map(function (e) { return e.type === "birth" ? "🎂 اليوم عيد ميلاد " + shortName(e.p) : e.type === "death" ? "🕯️ اليوم ذكرى " + shortName(e.p) + "، " + rahma(e.p) : "🌿 اليوم ذكرى ميلاد " + shortName(e.p); }).join(" · ")) + "</span>";
    bar.classList.add("show");
    bar.onclick = function () { openPerson(t[0].p.id); };
  }

  var evF = "all";
  $("evFilter").addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    evF = b.dataset.f;
    this.querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("on", c === b); });
    renderEvents();
  });
  function renderEvents() {
    var list = events().filter(function (e) { return evF === "all" || (evF === "birth" ? e.type === "birth" : e.type !== "birth"); });
    var h = "", lastKey = "";
    list.forEach(function (e) {
      var key = e.occ.getFullYear() + "-" + e.occ.getMonth();
      if (key !== lastKey) { lastKey = key; h += '<div class="month">' + MONTHS[e.occ.getMonth()] + " " + e.occ.getFullYear() + "</div>"; }
      var cls = "ev" + (e.days === 0 ? " today" : "") + (e.type !== "birth" ? " memorial" : "");
      var when = e.days === 0 ? "<b>اليوم</b>" : e.days === 1 ? "<b>غدًا</b>" : "بعد<b>" + e.days + "</b>" + (e.days <= 10 ? "أيام" : "يومًا");
      h += '<button type="button" class="' + cls + '" data-id="' + esc(e.p.id) + '">' + avatar(e.p) + '<span class="meta"><span class="t">' + esc(evTitle(e)) + '</span><br><span class="d">' + esc(evDetail(e)) + '</span></span><span class="when">' + when + "</span></button>";
    });
    $("evList").innerHTML = h || '<p class="empty">لا توجد مناسبات بعد. أضف تواريخ الميلاد والوفاة من بطاقات الأفراد.</p>';
    var missing = people.filter(function (p) { return p.status !== "dead" ? !validDM(p.birth) : !validDM(p.death); });
    $("evMissing").innerHTML = missing.length ? '<div class="about"><h3>تواريخ ناقصة</h3><span class="d">هؤلاء لا تظهر مناسباتهم بعد — افتح بطاقة الفرد في وضع التعديل وأضف التاريخ:</span><div class="links" style="margin-top:8px">' +
      missing.map(function (p) { return '<button type="button" class="plink" data-id="' + esc(p.id) + '">' + avatar(p, 28) + esc(shortName(p)) + "</button>"; }).join("") + "</div></div>" : "";
  }
  $("view-events").addEventListener("click", function (e) {
    var b = e.target.closest("[data-id]"); if (b) openPerson(b.dataset.id);
  });
  $("icsAll").onclick = function () {
    var list = events();
    if (!list.length) return toast("لا توجد مناسبات لإضافتها بعد");
    download("family-events.ics", icsFor(list), "text/calendar;charset=utf-8");
    toast("افتح الملف ليُضاف " + list.length + " مناسبة إلى تقويمك مع تذكير");
  };

  var kindF = "all";
  $("kindFilter").addEventListener("click", function (e) {
    var b = e.target.closest(".chip"); if (!b) return;
    kindF = b.dataset.k;
    this.querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("on", c === b); });
    renderPeople();
  });
  $("q").addEventListener("input", renderPeople);
  function norm(s) { return String(s || "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[\u064B-\u0652]/g, ""); }
  function renderPeople() {
    var q = norm($("q").value.trim());
    var list = people.filter(function (p) {
      return (kindF === "all" || p.kind === kindF) && (!q || norm(p.name + " " + (p.short || "") + " " + (p.rel || "")).indexOf(q) > -1);
    });
    var dead = people.filter(function (p) { return p.status === "dead"; }).length;
    $("peopleSub").textContent = people.length + " فردًا في الشجرة" + (dead === 1 ? "، منهم واحد رحل عنّا رحمه الله" : dead ? "، منهم " + dead + " رحلوا عنّا رحمهم الله" : "") + ". اضغط على أي فرد لعرض بطاقته.";
    $("peopleGrid").innerHTML = list.map(function (p) {
      var tags = '<span class="tag">' + esc(KIND_ONE[p.kind] || "") + "</span>";
      if (validDM(p.birth)) tags += '<span class="tag">🎂 ' + esc(fmtDate({ d: p.birth.d, m: p.birth.m })) + "</span>";
      if (photoCounts[p.id]) tags += '<span class="tag">📷 ' + photoCounts[p.id] + "</span>";
      if (p.status === "dead") tags += '<span class="tag">🕊 ' + esc(rahma(p)) + "</span>";
      return '<button type="button" class="pcard" data-id="' + esc(p.id) + '">' + avatar(p) + "<b>" + esc(p.name) + "</b><small>" + esc(p.rel || "") + '</small><span class="tags">' + tags + "</span></button>";
    }).join("") || '<p class="empty">لا يوجد اسم يطابق بحثك.</p>';
  }
  $("peopleGrid").addEventListener("click", function (e) { var b = e.target.closest("[data-id]"); if (b) openPerson(b.dataset.id); });

  /* ================= Person sheet ================= */
  var formOpen = false;
  function openPerson(id) {
    if (!byId[id]) return;
    currentId = id; formOpen = false; album = [];
    hlSet = lineage(id); applyHighlight();
    renderSheet();
    $("sheet").classList.add("show"); $("scrim").classList.add("show");
    $("sBody").scrollTop = 0;
    try { history.replaceState(null, "", "?p=" + encodeURIComponent(id)); } catch (e) {}
    loadAlbum(id);
  }
  function closeSheet() {
    $("sheet").classList.remove("show"); $("scrim").classList.remove("show");
    currentId = null; formOpen = false; hlSet = null; applyHighlight();
    try { history.replaceState(null, "", location.pathname); } catch (e) {}
  }
  $("sClose").onclick = closeSheet;
  $("scrim").onclick = closeSheet;
  // swipe the sheet down to close it
  (function () {
    var sy = null, sh = $("sheet");
    sh.addEventListener("touchstart", function (e) { sy = $("sBody").scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    sh.addEventListener("touchmove", function (e) {
      if (sy == null || window.innerWidth >= 900) return;
      var d = e.touches[0].clientY - sy;
      if (d > 0) { sh.style.transition = "none"; sh.style.transform = "translateY(" + d + "px)"; }
    }, { passive: true });
    sh.addEventListener("touchend", function (e) {
      if (sy == null) return;
      var d = e.changedTouches[0].clientY - sy; sy = null;
      sh.style.transition = ""; sh.style.transform = "";
      if (d > 110) closeSheet();
    });
  })();

  function plinks(list) {
    return '<div class="links">' + list.map(function (q) { return '<button type="button" class="plink" data-go="' + esc(q.id) + '">' + avatar(q, 28) + esc(shortName(q)) + "</button>"; }).join("") + "</div>";
  }
  function renderSheet() {
    var p = byId[currentId]; if (!p) return;
    if (formOpen) return renderForm(p);
    var pills = '<span class="pill">' + esc(KIND_ONE[p.kind] || "") + "</span>";
    var age = ageNow(p.birth);
    if (p.status === "dead") pills += '<span class="pill">🕊 ' + esc(rahma(p)) + "</span>";
    else if (age != null) pills += '<span class="pill">' + yearsWord(age) + "</span>";
    var evs = events().filter(function (e) { return e.p.id === p.id; });
    var evT = evs.find(function (e) { return e.days === 0; });
    if (evT) pills += '<span class="pill gold">' + (evT.type === "birth" ? "🎂 عيد ميلاد" + (female(p) ? "ها" : "ه") + " اليوم" : "🕯️ ذكرا" + (female(p) ? "ها" : "ه") + " اليوم") + "</span>";

    var big = p.photo ? '<img src="' + esc(p.photo) + '" alt="صورة ' + esc(p.name) + '">' : "<i>" + esc(initialOf(p)) + "</i>";
    var h = '<div class="hero' + (p.status === "dead" ? " dead" : "") + '"><div class="cover">' + (p.photo ? '<img src="' + esc(p.photo) + '" alt="">' : "") + "</div>" +
      '<div class="big"><span>' + big + "</span></div>" +
      '<h2 id="sName">' + esc(p.name) + "</h2>" + (p.rel ? "<p>" + esc(p.rel) + "</p>" : "") +
      '<div class="pills">' + pills + "</div>" +
      '<div class="photoedit"><button type="button" class="btn sm" data-act="mainPhoto">' + ico("camera") + (p.photo ? "تغيير الصورة" : "إضافة صورة") + "</button>" +
      (p.photo ? '<button type="button" class="btn sm" data-act="delMain">' + ico("trash") + "حذف</button>" : "") + "</div></div>";

    h += '<div class="facts">';
    // birth
    var bTxt = validDM(p.birth) ? esc(fmtDate(p.birth)) : '<small>غير مُدخل بعد</small>';
    var bActs = "";
    var eB = evs.find(function (e) { return e.type === "birth" || e.type === "bornMemory"; });
    if (eB) {
      bTxt += "<br><small>" + esc(e0(eB)) + "</small>";
      bActs = '<div class="acts"><a class="btn sm" target="_blank" rel="noopener" href="' + esc(gcalUrl(eB)) + '">' + ico("cal") + "تقويم Google</a><button type=\"button\" class=\"btn sm\" data-ics=\"" + eB.type + '">ملف تذكير</button></div>';
    }
    h += '<div class="fact">' + ico("cake") + '<div><div class="k">تاريخ الميلاد</div><div class="v">' + bTxt + "</div>" + bActs + "</div></div>";
    // death
    if (p.status === "dead") {
      var dTxt = validDM(p.death) ? esc(fmtDate(p.death)) : '<small>تاريخ الوفاة غير مُدخل بعد</small>';
      var dActs = "", eD = evs.find(function (e) { return e.type === "death"; });
      if (eD) {
        dTxt += "<br><small>" + esc(e0(eD)) + "</small>";
        dActs = '<div class="acts"><a class="btn sm" target="_blank" rel="noopener" href="' + esc(gcalUrl(eD)) + '">' + ico("cal") + 'تقويم Google</a><button type="button" class="btn sm" data-ics="death">ملف تذكير</button></div>';
      }
      h += '<div class="fact">' + ico("dove") + '<div><div class="k">ذكرى الوفاة — ' + esc(rahma(p)) + '</div><div class="v">' + dTxt + "</div>" + dActs + "</div></div>";
    }
    var sp = spouseOf(p);
    if (sp || p.spouse) h += '<div class="fact">' + ico("ring") + '<div><div class="k">' + (female(p) ? "الزوج" : "الزوجة") + '</div><div class="v">' + (sp ? plinks([sp]) : esc(p.spouse)) + "</div></div></div>";
    var par = p.parents.map(function (id) { return byId[id]; }).filter(Boolean);
    if (par.length) h += '<div class="fact">' + ico("family") + '<div><div class="k">الوالدان</div><div class="v">' + plinks(par) + "</div></div></div>";
    var kids = childrenOf(p.id);
    if (kids.length || p.kids) h += '<div class="fact">' + ico("leaf") + '<div><div class="k">الأبناء</div><div class="v">' + (kids.length ? plinks(kids) : esc(p.kids)) + "</div></div></div>";
    var sib = siblingsOf(p);
    if (sib.length) h += '<div class="fact">' + ico("users") + '<div><div class="k">الإخوة والأخوات</div><div class="v">' + plinks(sib) + "</div></div></div>";
    h += '<div class="fact">' + ico("note") + '<div style="flex:1"><div class="k">ذكريات وملاحظات</div><div class="v notes">' + (p.notes ? esc(p.notes) : "<small>لا توجد ملاحظات بعد.</small>") + "</div></div></div>";
    h += "</div>";

    h += '<div class="sec-h"><h3>ألبوم الصور</h3><button type="button" class="btn sm gold editonly" data-act="addPhotos">' + ico("image") + "إضافة صور</button></div>";
    h += '<div class="album" id="albumGrid"><p class="empty">جارٍ تحميل الصور…</p></div>';

    h += '<div class="sheet-actions">' +
      '<button type="button" class="btn" data-act="locate">' + ico("pin") + "مكانه في الشجرة</button>" +
      '<button type="button" class="btn" data-act="share">' + ico("share") + "مشاركة</button>" +
      '<button type="button" class="btn green editonly" data-act="edit">' + ico("edit") + "تعديل البيانات</button>" +
      "</div>";
    $("sBody").innerHTML = h;
    renderAlbum();
  }
  function e0(e) {
    var w = whenText(e.days);
    if (e.type === "birth") return (e.days === 0 ? "🎉 " : "") + "عيد ميلاده القادم ".replace("ه ", female(e.p) ? "ها " : "ه ") + w + (e.turning ? " — " + yearsWord(e.turning) : "");
    if (e.type === "death") return "الذكرى القادمة " + w + (e.years ? " — " + yearsWord(e.years) + " على رحيل" + (female(e.p) ? "ها" : "ه") : "");
    return "ذكرى ميلاد" + (female(e.p) ? "ها" : "ه") + " " + w;
  }

  $("sBody").addEventListener("click", function (e) {
    var go = e.target.closest("[data-go]"); if (go) return openPerson(go.dataset.go);
    var ic = e.target.closest("[data-ics]");
    if (ic) {
      var ev = events().find(function (x) { return x.p.id === currentId && x.type === ic.dataset.ics; });
      if (ev) { download(currentId + "-" + ev.type + ".ics", icsFor([ev]), "text/calendar;charset=utf-8"); toast("افتح الملف ليُضاف التذكير السنوي إلى تقويمك"); }
      return;
    }
    var ph = e.target.closest("[data-photo]"); if (ph) return openLightbox(+ph.dataset.photo);
    var b = e.target.closest("[data-act]"); if (!b) return;
    var act = b.dataset.act, p = byId[currentId];
    if (act === "edit") { formOpen = true; renderForm(p); $("sBody").scrollTop = 0; }
    else if (act === "locate") { var id = currentId; closeSheet(); showView("tree"); currentId = id; hlSet = lineage(id); centerOn(byId[id], 0.9); applyHighlight(); }
    else if (act === "share") shareLink(p);
    else if (act === "mainPhoto") $("fileMain").click();
    else if (act === "delMain") {
      if (!confirm("حذف الصورة الرئيسية لـ " + shortName(p) + "؟")) return;
      rpc("tree_set_photo", { p_id: p.id, p_photo: null }).then(function () { p.photo = null; saveCache(); renderAll(); renderSheet(); toast("تم حذف الصورة"); }).catch(function (err) { toast(failMsg(err)); });
    } else if (act === "addPhotos") $("fileAlbum").click();
  });
  function shareLink(p) {
    var url = "https://tree.albushra.app/?p=" + encodeURIComponent(p.id);
    var text = "شجرة العائلة — " + p.name;
    if (navigator.share) navigator.share({ title: text, url: url }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast("تم نسخ الرابط"); });
    else window.open("https://wa.me/?text=" + encodeURIComponent(text + "\n" + url));
  }

  /* ================= Album ================= */
  function loadAlbum(id) {
    if (!online) { album = []; renderAlbum(); return; }
    sb("/rest/v1/tree_photos?person_id=eq." + encodeURIComponent(id) + "&select=id,img,caption,created_at&order=created_at.asc")
      .then(function (rows) { if (currentId !== id) return; album = rows; photoCounts[id] = rows.length; renderAlbum(); })
      .catch(function () { if (currentId === id) { album = []; renderAlbum(true); } });
  }
  function renderAlbum(failed) {
    var g = $("albumGrid"); if (!g) return;
    if (!album.length) {
      g.innerHTML = '<p class="empty">' + (failed ? "تعذّر تحميل الصور." : editing ? "لا توجد صور بعد — أضف صورًا من زر «إضافة صور»." : "لا توجد صور في الألبوم بعد.") + "</p>";
      return;
    }
    g.innerHTML = album.map(function (a, i) { return '<button type="button" data-photo="' + i + '" aria-label="' + esc(a.caption || "صورة " + (i + 1)) + '"><img src="' + esc(a.img) + '" alt="" loading="lazy"></button>'; }).join("");
  }

  /* ================= Images ================= */
  function readImage(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { res(img); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("image")); };
      img.src = url;
    });
  }
  function toJpeg(img, max, square, quality, limit) {
    var w = img.naturalWidth, h = img.naturalHeight, sx = 0, sy = 0, sw = w, sh = h;
    if (square) { var m = Math.min(w, h); sx = (w - m) / 2; sy = (h - m) / 2.6; sw = sh = m; }
    var k = Math.min(1, max / Math.max(sw, sh));
    var c = document.createElement("canvas");
    c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    var x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    var q = quality, out = c.toDataURL("image/jpeg", q);
    while (out.length > limit && q > 0.4) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
    return out;
  }
  $("fileMain").addEventListener("change", function () {
    var f = this.files && this.files[0]; this.value = "";
    var p = byId[currentId]; if (!f || !p) return;
    toast("جارٍ رفع الصورة…", 10000);
    readImage(f).then(function (img) {
      var data = toJpeg(img, 360, true, 0.86, 120000);
      return rpc("tree_set_photo", { p_id: p.id, p_photo: data }).then(function () { p.photo = data; saveCache(); renderAll(); renderSheet(); toast("تم حفظ الصورة 📷"); });
    }).catch(function (err) { toast(err && err.message === "image" ? "تعذّر قراءة هذه الصورة" : failMsg(err)); });
  });
  $("fileAlbum").addEventListener("change", function () {
    var files = Array.prototype.slice.call(this.files || []); this.value = "";
    var id = currentId; if (!files.length || !id) return;
    var done = 0, failed = 0;
    files.reduce(function (chain, f, i) {
      return chain.then(function () {
        toast("جارٍ رفع الصورة " + (i + 1) + " من " + files.length + "…", 20000);
        return readImage(f).then(function (img) {
          var data = toJpeg(img, 1400, false, 0.82, 1100000);
          return rpc("tree_add_photo", { p_person: id, p_img: data, p_caption: "" }).then(function (r) {
            done++;
            if (currentId === id) { album.push({ id: r.id, img: data, caption: "" }); renderAlbum(); }
            photoCounts[id] = (photoCounts[id] || 0) + 1;
            // the first album photo becomes the main photo when there is none
            var p = byId[id];
            if (p && !p.photo) {
              var thumb = toJpeg(img, 360, true, 0.86, 120000);
              return rpc("tree_set_photo", { p_id: id, p_photo: thumb }).then(function () { p.photo = thumb; renderNodes(); if (currentId === id) renderSheet(); });
            }
          });
        }).catch(function (err) { failed++; if (err && err.code === "pin") throw err; });
      });
    }, Promise.resolve()).then(function () {
      renderPeople(); saveCache();
      toast(failed ? "تم رفع " + done + " وتعذّر " + failed : "تمت إضافة " + done + " صورة إلى الألبوم 📷");
    }).catch(function (err) { toast(failMsg(err)); });
  });

  /* ================= Lightbox ================= */
  function openLightbox(i) { lbIndex = i; showLb(); $("lightbox").classList.add("show"); }
  function showLb() {
    var a = album[lbIndex]; if (!a) return;
    $("lbImg").src = a.img;
    $("lbCaption").textContent = (a.caption || "") + "  (" + (lbIndex + 1) + " / " + album.length + ")";
  }
  function lbStep(d) { if (!album.length) return; lbIndex = (lbIndex + d + album.length) % album.length; showLb(); }
  $("lbClose").onclick = function () { $("lightbox").classList.remove("show"); };
  $("lbNext").onclick = function () { lbStep(1); };
  $("lbPrev").onclick = function () { lbStep(-1); };
  (function () {
    var sx = null;
    $("lbImgWrap").addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; }, { passive: true });
    $("lbImgWrap").addEventListener("touchend", function (e) {
      if (sx == null) return; var d = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(d) > 50) lbStep(d > 0 ? 1 : -1); // RTL: swipe right = next
    });
  })();
  document.addEventListener("keydown", function (e) {
    if ($("lightbox").classList.contains("show")) {
      if (e.key === "Escape") $("lbClose").onclick();
      else if (e.key === "ArrowLeft") lbStep(1);
      else if (e.key === "ArrowRight") lbStep(-1);
    } else if (e.key === "Escape" && $("pinModal").classList.contains("show")) closeModal();
    else if (e.key === "Escape" && $("sheet").classList.contains("show")) closeSheet();
  });
  $("lbDel").onclick = function () {
    var a = album[lbIndex]; if (!a || !confirm("حذف هذه الصورة من الألبوم؟")) return;
    rpc("tree_delete_photo", { p_photo: a.id }).then(function () {
      album.splice(lbIndex, 1); photoCounts[currentId] = album.length; renderAlbum(); renderPeople();
      if (!album.length) $("lbClose").onclick(); else lbStep(0);
      toast("تم حذف الصورة");
    }).catch(function (err) { toast(failMsg(err)); });
  };
  $("lbCap").onclick = function () {
    var a = album[lbIndex]; if (!a) return;
    var c = prompt("وصف الصورة (مثال: عيد 2019 في بيت الجد)", a.caption || "");
    if (c == null) return;
    c = c.trim().slice(0, 500);
    rpc("tree_update_photo", { p_photo: a.id, p_caption: c }).then(function () { a.caption = c; showLb(); toast("تم حفظ الوصف"); }).catch(function (err) { toast(failMsg(err)); });
  };
  $("lbMain").onclick = function () {
    var a = album[lbIndex], p = byId[currentId]; if (!a || !p) return;
    var img = new Image();
    img.onload = function () {
      var thumb = toJpeg(img, 360, true, 0.86, 120000);
      rpc("tree_set_photo", { p_id: p.id, p_photo: thumb }).then(function () { p.photo = thumb; saveCache(); renderAll(); renderSheet(); toast("أصبحت الصورة الرئيسية ⭐"); }).catch(function (err) { toast(failMsg(err)); });
    };
    img.src = a.img;
  };

  /* ================= Edit form ================= */
  function opt(v, label, sel) { return '<option value="' + esc(v) + '"' + (sel ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function dateFields(prefix, x) {
    x = x || {};
    var d = '<select name="' + prefix + 'd">' + opt("", "اليوم", !x.d);
    for (var i = 1; i <= 31; i++) d += opt(i, i, x.d === i);
    d += "</select>";
    var m = '<select name="' + prefix + 'm">' + opt("", "الشهر", !x.m);
    MONTHS.forEach(function (n, i) { m += opt(i + 1, n, x.m === i + 1); });
    m += "</select>";
    var y = '<input name="' + prefix + 'y" inputmode="numeric" maxlength="4" placeholder="السنة" value="' + esc(x.y || "") + '">';
    return '<div class="three">' + d + m + y + "</div>";
  }
  function personOptions(selected, exclude, emptyLabel) {
    var h = opt("", emptyLabel, !selected);
    people.forEach(function (q) { if (q.id !== exclude) h += opt(q.id, q.name, q.id === selected); });
    return h;
  }
  function renderForm(p) {
    var isNew = !p.id || !byId[p.id];
    var fa = p.parents.filter(function (id) { return byId[id] && !female(byId[id]); })[0] || "";
    var mo = p.parents.filter(function (id) { return byId[id] && female(byId[id]); })[0] || "";
    if (!fa && !mo && p.parents.length) fa = p.parents[0];
    var h = '<div class="hero"><div class="cover"></div><h2 id="sName">' + (isNew ? "فرد جديد" : "تعديل: " + esc(shortName(p))) + "</h2><p>الحقول المعلَّمة بنجمة مطلوبة، والباقي اختياري.</p></div>" +
      '<form class="form" id="pForm" autocomplete="off">' +
      '<label>الاسم الكامل *<input name="name" required maxlength="80" value="' + esc(p.name || "") + '"></label>' +
      '<label>الاسم المختصر (يظهر على الشجرة)<input name="short" maxlength="30" value="' + esc(p.short || "") + '"></label>' +
      '<div class="two"><label>النوع<select name="gender">' + opt("m", "ذكر", p.gender !== "f") + opt("f", "أنثى", p.gender === "f") + "</select></label>" +
      '<label>مكانه في الشجرة<select name="kind">' + opt("root", "الجذور", p.kind === "root") + opt("center", "الجذع", p.kind === "center") + opt("branch", "الأغصان", p.kind === "branch") + opt("fruit", "الثمار", !p.kind || p.kind === "fruit") + "</select></label></div>" +
      '<label>صلة القرابة باختصار<input name="rel" maxlength="160" placeholder="مثال: ابن البشري وخالدة، الأخ الثالث" value="' + esc(p.rel || "") + '"></label>' +
      '<fieldset><legend>🎂 تاريخ الميلاد</legend>' + dateFields("b", p.birth) + "</fieldset>" +
      '<label>الحالة<select name="status">' + opt("alive", "على قيد الحياة", p.status !== "dead") + opt("dead", "متوفّى — رحمه الله", p.status === "dead") + "</select></label>" +
      '<fieldset id="deathBox"' + (p.status === "dead" ? "" : ' hidden') + '><legend>🕊 تاريخ الوفاة (لذكرى الوفاة)</legend>' + dateFields("d", p.death) + "</fieldset>" +
      '<fieldset><legend>الوالدان (يرسمان الخيوط الذهبية)</legend><div class="two">' +
      '<select name="father" aria-label="الأب">' + personOptions(fa, p.id, "الأب — غير موجود في الشجرة") + "</select>" +
      '<select name="mother" aria-label="الأم">' + personOptions(mo, p.id, "الأم — غير موجودة في الشجرة") + "</select></div></fieldset>" +
      '<fieldset><legend>💍 الزوج / الزوجة</legend><select name="spouseId">' + personOptions(p.spouseId || "", p.id, "ليس في الشجرة (اكتب الاسم بالأسفل)") + "</select>" +
      '<input name="spouse" maxlength="60" placeholder="اسم الزوج/الزوجة إن لم يكن في الشجرة" value="' + esc(p.spouse || "") + '"></fieldset>' +
      '<label>ذكريات وملاحظات<textarea name="notes" maxlength="4000" placeholder="اكتب قصة قصيرة أو ذكرى أو معلومة…">' + esc(p.notes || "") + "</textarea></label>" +
      '<div class="sheet-actions"><button type="submit" class="btn green">' + ico("edit") + "حفظ</button>" +
      '<button type="button" class="btn" id="fCancel">إلغاء</button></div>' +
      (isNew ? "" : '<button type="button" class="btn danger" id="fDelete">' + ico("trash") + "حذف هذا الفرد من الشجرة</button>") +
      "</form>";
    $("sBody").innerHTML = h;
    var f = $("pForm");
    f.status.onchange = function () { $("deathBox").hidden = f.status.value !== "dead"; };
    $("fCancel").onclick = function () { if (isNew) closeSheet(); else { formOpen = false; renderSheet(); } };
    if (!isNew) $("fDelete").onclick = function () { deletePerson(p); };
    f.onsubmit = function (e) {
      e.preventDefault();
      var dm = function (pre) {
        var d = +f[pre + "d"].value, m = +f[pre + "m"].value, y = +f[pre + "y"].value;
        if (!d || !m) return null;
        var o = { d: d, m: m }; if (y >= 1850 && y <= 2100) o.y = y; return o;
      };
      var q = Object.assign({}, p);
      q.name = f.name.value.trim(); if (!q.name) return toast("اكتب الاسم أولًا");
      q.short = f.short.value.trim() || q.name.split(" ").slice(0, 2).join(" ");
      q.gender = f.gender.value; q.kind = f.kind.value; q.rel = f.rel.value.trim();
      q.birth = dm("b"); q.status = f.status.value; q.death = q.status === "dead" ? dm("d") : null;
      q.parents = [f.father.value, f.mother.value].filter(Boolean);
      var oldSp = p.spouseId;
      q.spouseId = f.spouseId.value || null; q.spouse = q.spouseId ? "" : f.spouse.value.trim();
      q.notes = f.notes.value.trim();
      if (!q.id) q.id = "p-" + Date.now().toString(36);
      if (q.x == null) { var c = viewCenterPct(); q.x = c.x; q.y = c.y; }
      var btn = f.querySelector("[type=submit]"); btn.disabled = true;
      var tasks = [rpc("tree_save_person", { p_id: q.id, p_data: toData(q), p_sort: isNew ? null : q.sort })];
      // keep spouse links symmetric
      if (q.spouseId && byId[q.spouseId] && byId[q.spouseId].spouseId !== q.id) {
        var s = byId[q.spouseId]; s.spouseId = q.id; s.spouse = "";
        tasks.push(rpc("tree_save_person", { p_id: s.id, p_data: toData(s), p_sort: s.sort }));
      }
      if (oldSp && oldSp !== q.spouseId && byId[oldSp] && byId[oldSp].spouseId === q.id) {
        var o2 = byId[oldSp]; o2.spouseId = null;
        tasks.push(rpc("tree_save_person", { p_id: o2.id, p_data: toData(o2), p_sort: o2.sort }));
      }
      Promise.all(tasks).then(function () {
        if (isNew) { q.sort = people.length ? Math.max.apply(null, people.map(function (x) { return x.sort || 0; })) + 1 : 0; people.push(q); }
        else Object.assign(p, q);
        setPeople(people); saveCache();
        formOpen = false; currentId = q.id; renderAll(); renderSheet(); hlSet = lineage(q.id); applyHighlight();
        toast(isNew ? "أُضيف " + shortName(q) + " إلى الشجرة 🌿 — اسحبه لمكانه المناسب" : "تم حفظ تعديلات " + shortName(q) + " ✅");
        if (isNew) loadAlbum(q.id);
      }).catch(function (err) { btn.disabled = false; toast(failMsg(err)); });
    };
  }
  function viewCenterPct() {
    var r = stage.getBoundingClientRect();
    var x = (r.width / 2 - tx) / scale, y = (r.height / 2 - ty) / scale;
    return { x: +(Math.min(95, Math.max(5, x / WORLD_W * 100))).toFixed(1), y: +(Math.min(92, Math.max(6, y / WORLD_H * 100))).toFixed(1) };
  }
  function savePerson(p, msg) {
    rpc("tree_save_person", { p_id: p.id, p_data: toData(p), p_sort: p.sort }).then(function () { saveCache(); toast(msg); }).catch(function (err) { toast(failMsg(err)); loadAll(); });
  }
  function deletePerson(p) {
    var kids = childrenOf(p.id);
    if (!confirm("حذف " + p.name + " وصوره من الشجرة نهائيًا؟" + (kids.length ? "\nسيبقى أبناؤه في الشجرة بلا رابط به." : ""))) return;
    rpc("tree_delete_person", { p_id: p.id }).then(function () {
      var tasks = [];
      people.forEach(function (q) {
        var ch = false;
        if (q.parents.indexOf(p.id) > -1) { q.parents = q.parents.filter(function (x) { return x !== p.id; }); ch = true; }
        if (q.spouseId === p.id) { q.spouseId = null; ch = true; }
        if (ch) tasks.push(rpc("tree_save_person", { p_id: q.id, p_data: toData(q), p_sort: q.sort }));
      });
      return Promise.all(tasks);
    }).then(function () {
      people = people.filter(function (q) { return q.id !== p.id; }); setPeople(people); saveCache();
      closeSheet(); renderAll(); toast("تم حذف " + shortName(p));
    }).catch(function (err) { toast(failMsg(err)); });
  }
  $("addBtn").onclick = function () {
    if (!editing) return;
    currentId = "__new"; formOpen = true; hlSet = null; applyHighlight();
    renderForm({ parents: [], kind: "fruit", gender: "m", status: "alive" });
    $("sheet").classList.add("show"); $("scrim").classList.add("show"); $("sBody").scrollTop = 0;
  };

  /* ================= Edit mode / PIN ================= */
  function setEditing(on) {
    editing = on; document.body.classList.toggle("editing", on);
    $("lockBtn").classList.toggle("on", on);
    $("lockBtn").innerHTML = ico(on ? "unlock" : "lock");
    $("lockBtn").setAttribute("aria-label", on ? "خيارات وضع التعديل" : "وضع التعديل");
    if ($("sheet").classList.contains("show") && byId[currentId] && !formOpen) renderSheet();
    renderAlbum();
  }
  function closeModal() { $("pinModal").classList.remove("show"); }
  function pinForm(title, text, onOk) {
    $("pinCard").innerHTML = '<h3 id="pinTitle">' + title + "</h3><p>" + text + '</p><input class="pinin" id="pinIn" type="password" inputmode="numeric" autocomplete="off" maxlength="12" aria-label="الرمز"><div class="err" id="pinErr"></div>' +
      '<div class="row"><button type="button" class="btn green" id="pinOk">متابعة</button><button type="button" class="btn" id="pinCancel">إلغاء</button></div>';
    $("pinModal").classList.add("show");
    var inp = $("pinIn"); setTimeout(function () { inp.focus(); }, 50);
    $("pinCancel").onclick = closeModal;
    var go = function () { var v = inp.value.trim(); if (v.length < 4) { $("pinErr").textContent = "الرمز من 4 أرقام على الأقل"; return; } $("pinOk").disabled = true; onOk(v, function (msg) { $("pinOk").disabled = false; $("pinErr").textContent = msg; inp.select(); }); };
    $("pinOk").onclick = go;
    inp.onkeydown = function (e) { if (e.key === "Enter") go(); };
  }
  $("lockBtn").onclick = function () {
    if (!online) return toast("التعديل يحتاج اتصالًا بالإنترنت");
    if (!editing) {
      pinForm("وضع التعديل", "اكتب رمز العائلة لتضيف الصور والأفراد والتواريخ. كل تعديل يظهر لكل من يفتح الشجرة.", function (v, fail) {
        sb("/rest/v1/rpc/tree_check_pin", { method: "POST", body: { p_pin: v } }).then(function (r) {
          if (!r.ok) return fail("الرمز غير صحيح (بعد 10 محاولات خاطئة يُقفل التعديل 10 دقائق)");
          pin = v; try { sessionStorage.setItem(PIN_KEY, v); } catch (e) {}
          closeModal(); setEditing(true);
          toast("وضع التعديل مفتوح ✏️ — اسحب أي فرد لتحريكه، واضغطه لتعديله");
        }).catch(function () { fail("تعذّر الاتصال، حاول مرة أخرى"); });
      });
      return;
    }
    $("pinCard").innerHTML = '<h3 id="pinTitle">وضع التعديل مفتوح</h3><p>أنت تعدّل الشجرة الآن. يمكنك الخروج إلى وضع المعاينة أو تغيير رمز العائلة.</p>' +
      '<div class="row" style="flex-direction:column;align-items:stretch"><button type="button" class="btn green" id="mExit">' + ico("lock") + 'الخروج من وضع التعديل</button><button type="button" class="btn" id="mPin">تغيير رمز التعديل</button><button type="button" class="btn" id="mExport">تنزيل نسخة احتياطية (JSON)</button><button type="button" class="btn" id="mCancel">رجوع</button></div>';
    $("pinModal").classList.add("show");
    $("mCancel").onclick = closeModal;
    $("mExit").onclick = function () { pin = null; try { sessionStorage.removeItem(PIN_KEY); } catch (e) {} setEditing(false); closeModal(); toast("عدت إلى وضع المعاينة"); };
    $("mExport").onclick = function () {
      download("family-tree-backup.json", JSON.stringify(people.map(function (p) { var q = Object.assign({}, p); delete q.photo; return q; }), null, 2), "application/json");
      closeModal();
    };
    $("mPin").onclick = function () {
      pinForm("رمز جديد", "اكتب الرمز الجديد (4 إلى 12 رقمًا). أرسله لمن تريد أن يعدّل الشجرة.", function (v, fail) {
        if (!/^[0-9]{4,12}$/.test(v)) return fail("أرقام فقط، من 4 إلى 12");
        rpc("tree_change_pin", { p_new: v }).then(function () {
          pin = v; try { sessionStorage.setItem(PIN_KEY, v); } catch (e) {}
          closeModal(); toast("تم تغيير رمز التعديل ✅");
        }).catch(function (err) { fail(failMsg(err)); });
      });
    };
  };
  $("pinModal").addEventListener("click", function (e) { if (e.target === this) closeModal(); });

  /* ================= Boot ================= */
  function boot() {
    var cached = loadCache();
    if (cached && cached.people && cached.people.length) { setPeople(cached.people); photoCounts = cached.photoCounts || {}; }
    else setPeople((window.TREE_SEED || []).map(function (p, i) { return Object.assign({ sort: i, parents: [] }, p); }));
    renderAll();
    home(false); sizeSparkles();
    if (!reduced) { initMotes(); requestAnimationFrame(tick); initLeaves(); }
    try {
      var saved = sessionStorage.getItem(PIN_KEY);
      if (saved) { pin = saved; setEditing(true); }
    } catch (e) {}
    var deep = new URLSearchParams(location.search).get("p");
    loadAll().then(function () {
      if (deep && byId[deep]) { centerOn(byId[deep], 0.9); openPerson(deep); }
      if (editing) rpc("tree_check_pin", {}).catch(function () {});
    });
    setTimeout(function () { $("splash").classList.add("hide"); }, 350);
    document.addEventListener("visibilitychange", function () { if (!document.hidden && !formOpen && !editing) loadAll(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
