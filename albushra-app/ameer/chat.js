// Agent chat sheet, shared by the 2D dashboard (index.html) and the 3D HQ (hq.html).
// Talks only to the owner-locked /api/agents/* endpoints (worker/agents.js);
// the Claude API key stays in the Worker. Exposes window.AmeerChat:
//   open(id)           open the conversation with one agent
//   close()            close it
//   orders(el, onDone) render the work orders list into an element
//   list()             Promise of {configured, agents, orders}
// and fires `ameer-chat` events on window: {type: "open"|"thinking"|"reply"|"close", id}.
(function () {
  "use strict";
  var L = function () { return document.documentElement.lang === "en" ? 1 : 0; };
  var T = {
    send: ["إرسال", "Send"], ph: ["اكتب تعليماتك أو أمرًا جديدًا…", "Write an instruction or a new command…"],
    rules: ["التعليمات الدائمة", "Standing instructions"], rulesBtn: ["التعليمات", "Instructions"], rulesPh: ["مثال: ركّز هذا الشهر على سرعة الموقع وأخبرني بأي عطل فورًا.", "e.g. This month focus on site speed and tell me about any outage right away."],
    save: ["حفظ", "Save"], saved: ["حُفظت", "Saved"], reset: ["محادثة جديدة", "New chat"], resetQ: ["بدء محادثة جديدة؟ التعليمات الدائمة تبقى.", "Start a new chat? Standing instructions stay."],
    stand: ["قم من الكرسي", "Stand up"], close: ["إغلاق", "Close"], thinking: ["يفكّر…", "Thinking…"],
    hello: ["أنا جاهز. أعطني تعليمات جديدة أو اطلب عملًا على المنتج، وسأحفظ التعليمات الدائمة وأجهّز أوامر العمل.", "Ready. Give me new instructions or ask for work on the product; I'll keep standing instructions and prepare work orders."],
    notConf: ["لتعمل الدردشة أضف وكيلًا باسم Claude في تبويب «الوكلاء» واربطه بمفتاحه (MCP)، أو أضف ANTHROPIC_API_KEY لردود فورية.", "Chat needs a Claude API key in the Worker secrets (ANTHROPIC_API_KEY). Steps: docs/AMEER-AR.md → “Agent chat”."],
    err: ["تعذّر الرد", "No reply"], bad_key: ["مفتاح الخدمة غير صالح أو انتهى.", "The service key is invalid or expired."], provider_not_configured: ["هذا الوكيل ينتظر مفتاحه في أسرار GitHub (انظر docs/AMEER-AR.md ← «وكلاء من الخارج»).", "This agent needs its key in GitHub secrets (docs/AMEER-AR.md → “Agents from outside”)."], api_error: ["تعذّر الرد من الخدمة، حاول بعد قليل.", "The service did not answer, try again shortly."], rate_limited: ["ضغط على الخدمة، حاول بعد دقيقة.", "Rate limited, try again in a minute."],
    billing: ["رصيد حساب Claude API لا يكفي.", "The Claude API account has no credit."], timeout: ["استغرق الرد وقتًا طويلًا، أعد المحاولة.", "The reply took too long, try again."],
    aRules: ["حفظت التعليمات الدائمة", "Saved standing instructions"], aOrder: ["أمر عمل جديد", "New work order"], aNote: ["أُضيفت للملاحظات", "Added to notes"],
    orders: ["أوامر العمل", "Work orders"], noOrders: ["لا توجد أوامر عمل بعد. اطلبها من أي وكيل.", "No work orders yet. Ask any agent for one."],
    copy: ["نسخ لـ Claude Code", "Copy for Claude Code"], copied: ["نُسخ ✓", "Copied ✓"], done: ["تم", "Done"], reopen: ["إعادة فتح", "Reopen"], del: ["حذف", "Delete"],
    sendTo: ["أرسله إلى…", "Send to…"], send2: ["أرسل", "Send"], sending: ["جارٍ الإرسال…", "Sending…"], result: ["النتيجة", "Result"], working: ["قيد التنفيذ", "Working"], to: ["إلى", "to"],
    extOff: ["هذا الوكيل ينتظر مفتاحه في أسرار GitHub. الخطوات في docs/AMEER-AR.md ← «وكلاء من الخارج».", "This agent needs its key in GitHub secrets. Steps: docs/AMEER-AR.md → “Agents from outside”."],
    open: ["مفتوح", "Open"], closed: ["منجز", "Done"], high: ["عاجل", "High"], normal: ["عادي", "Normal"], low: ["منخفض", "Low"], startCC: ["افتح Claude Code", "Open Claude Code"],
  };
  var t = function (k) { return (T[k] || [k, k])[L()]; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var fire = function (type, id) { try { window.dispatchEvent(new CustomEvent("ameer-chat", { detail: { type: type, id: id } })); } catch (e) {} };
  var api = function (path, body) {
    return fetch(path, body === undefined ? { cache: "no-store", credentials: "same-origin" } : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-ameer": "1" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: "api_error" }; }); })
      .catch(function () { return { ok: false, error: "network" }; });
  };
  var nm = function (a) { return a ? a.name[L() ? "en" : "ar"] : ""; };
  var fmt = function (at) { try { return new Date(at).toLocaleTimeString(L() ? "en" : "ar", { hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } };

  var el = null, cur = null, busy = false, opts = {};
  function build() {
    if (el) return;
    el = document.createElement("section");
    el.className = "achat";
    el.hidden = true;
    el.setAttribute("role", "dialog");
    el.innerHTML =
      '<header><span class="av" aria-hidden="true"></span><div class="who"><b></b><small></small></div>' +
      '<button type="button" class="cb" data-a="rules" aria-expanded="false"></button><button type="button" class="cb" data-a="reset"></button><button type="button" class="cb x" data-a="close"></button></header>' +
      '<div class="rules" hidden><label></label><textarea maxlength="4000" rows="4"></textarea><button type="button" class="sbtn" data-a="save"></button></div>' +
      '<ol class="msgs" aria-live="polite"></ol>' +
      '<form><textarea rows="1" maxlength="4000" required></textarea><button class="sbtn" type="submit"></button></form>';
    document.body.appendChild(el);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-a]");
      if (!b) return;
      var a = b.dataset.a;
      if (a === "close") close();
      else if (a === "rules") { var r = el.querySelector(".rules"); r.hidden = !r.hidden; b.setAttribute("aria-expanded", String(!r.hidden)); if (!r.hidden) r.querySelector("textarea").focus(); }
      else if (a === "save") saveRules(b);
      else if (a === "reset") { if (confirm(t("resetQ"))) api("/api/agents/" + cur.id + "/reset", {}).then(function () { cur.log = []; paint(); }); }
    });
    var ta = el.querySelector("form textarea");
    ta.addEventListener("input", function () { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 140) + "px"; });
    ta.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && matchMedia("(pointer:fine)").matches) { e.preventDefault(); send(); } });
    el.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); send(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !el.hidden) close(); });
  }
  function labels() {
    el.querySelector('[data-a="rules"]').textContent = t("rulesBtn");
    el.querySelector('[data-a="reset"]').textContent = t("reset");
    el.querySelector('[data-a="close"]').textContent = opts.seated ? t("stand") : t("close");
    el.querySelector(".rules label").textContent = t("rules");
    el.querySelector(".rules textarea").placeholder = t("rulesPh");
    el.querySelector('[data-a="save"]').textContent = t("save");
    el.querySelector("form textarea").placeholder = t("ph");
    el.querySelector("form button").textContent = t("send");
  }
  function chip(a) {
    var k = a.type === "rules" ? "aRules" : a.type === "order" ? "aOrder" : "aNote";
    return '<span class="chip ' + esc(a.type) + '">✓ ' + esc(t(k)) + (a.title ? ": " + esc(a.title) : "") + "</span>";
  }
  function paint() {
    var a = cur.agent;
    el.style.setProperty("--c", a.color);
    var av = el.querySelector(".av");
    if (opts.logo) { av.innerHTML = '<img alt="" src="' + esc(opts.logo) + '">'; } else av.textContent = nm(a).trim().replace(/^ال/, "").charAt(0);
    el.querySelector(".who b").textContent = nm(a);
    el.querySelector(".who small").textContent = a.repo ? a.repo : a.ai ? "AI" : "";
    el.querySelector(".rules textarea").value = cur.rules || "";
    var items = cur.log.length ? cur.log : [{ role: "agent", text: cur.configured ? t("hello") : a.ext ? t("extOff") : t("notConf"), at: null }];
    var html = items.map(function (m) {
      return '<li class="' + (m.role === "me" ? "me" : "ag") + '"><p>' + esc(m.text).replace(/\n/g, "<br>") + "</p>" +
        (m.actions && m.actions.length ? '<div class="chips">' + m.actions.map(chip).join("") + "</div>" : "") +
        (m.at ? "<time>" + esc(fmt(m.at)) + "</time>" : "") + "</li>";
    }).join("");
    if (busy) html += '<li class="ag typing"><p>' + esc(t("thinking")) + '<span class="dots"><i></i><i></i><i></i></span></p></li>';
    var list = el.querySelector(".msgs");
    list.innerHTML = html;
    list.scrollTop = list.scrollHeight;
    var f = el.querySelector("form");
    f.querySelector("textarea").disabled = !cur.configured;
    f.querySelector("button").disabled = !cur.configured || busy;
  }
  function open(id, o) {
    build();
    opts = o || {};
    cur = { id: id, agent: { id: id, name: { ar: "…", en: "…" }, color: "#C9A24B" }, log: [], rules: "", configured: true };
    labels();
    el.hidden = false;
    el.querySelector(".rules").hidden = true;
    paint();
    fire("open", id);
    api("/api/agents/" + encodeURIComponent(id) + "/chat").then(function (j) {
      if (!cur || cur.id !== id) return;
      if (!j.ok) { cur.log = [{ role: "agent", text: t("err"), at: null }]; return paint(); }
      cur.agent = j.agent; cur.log = j.log || []; cur.rules = j.rules || ""; cur.configured = !!j.configured;
      paint();
      if (cur.configured && matchMedia("(pointer:fine)").matches) el.querySelector("form textarea").focus();
    });
  }
  // answers that arrive later (through Claude over MCP, or from Manus)
  setInterval(function () {
    if (!cur || busy || !el || el.hidden || document.hidden) return;
    var id = cur.id;
    api("/api/agents/" + encodeURIComponent(id) + "/chat").then(function (j) {
      if (!j.ok || busy || !cur || cur.id !== id || !j.log || j.log.length <= cur.log.length) return;
      cur.log = j.log; paint(); fire("reply", id);
    });
  }, 30000);
  function close() {
    if (!el || el.hidden) return;
    el.hidden = true;
    var id = cur && cur.id;
    cur = null;
    fire("close", id);
    if (opts.onClose) opts.onClose(id);
  }
  function send() {
    var ta = el.querySelector("form textarea");
    var v = ta.value.trim();
    if (!v || busy || !cur) return;
    var id = cur.id;
    busy = true;
    cur.log.push({ role: "me", text: v, at: new Date().toISOString() });
    ta.value = ""; ta.style.height = "auto";
    paint();
    fire("thinking", id);
    api("/api/agents/" + encodeURIComponent(id) + "/chat", { text: v, lang: L() ? "en" : "ar" }).then(function (j) {
      busy = false;
      if (!cur || cur.id !== id) return;
      if (j.ok) {
        cur.log = j.log;
        j.actions.forEach(function (a) { if (a.type === "rules") cur.rules = a.text; });
        if (j.actions.some(function (a) { return a.type !== "rules"; }) && opts.onChange) opts.onChange();
      } else {
        if (j.error === "not_configured" || j.error === "provider_not_configured") cur.configured = false;
        cur.log.push({ role: "agent", text: T[j.error] ? t(j.error) : j.error === "not_configured" ? t("notConf") : t("err") + " (" + (j.error || "?") + ")", at: null, err: true });
      }
      paint();
      fire("reply", id);
    });
  }
  function saveRules(b) {
    var v = el.querySelector(".rules textarea").value;
    api("/api/agents/" + cur.id + "/rules", { text: v }).then(function (j) {
      if (j.ok) { cur.rules = j.rules; b.textContent = t("saved") + " ✓"; setTimeout(function () { b.textContent = t("save"); }, 1500); }
    });
  }

  // Work orders (shared list; each one ready to paste into a Claude Code session)
  var cache = null;
  function list() { return api("/api/agents").then(function (j) { if (j.ok) cache = j; return j; }); }
  function orderText(o) {
    var a = cache && cache.agents.find(function (x) { return x.id === o.agent; });
    return (o.repo ? "Repository: aladeen35/" + o.repo + "\n" : "") + "Work order from the " + (a ? a.name.en : o.agent) + " agent (" + o.priority + " priority)\n\n" + o.title + "\n\n" + o.details;
  }
  function orders(box, onDone) {
    var draw = function (j) {
      var os = (j && j.orders) || [];
      var ag = function (id) { return ((j && j.agents) || []).find(function (x) { return x.id === id; }); };
      box.innerHTML = '<h4 class="ao-h">' + esc(t("orders")) + "</h4>" + (os.length ? '<ul class="aorders">' + os.map(function (o) {
        var a = ag(o.agent);
        var to = o.assignee && ag(o.assignee);
        var exts = ((j && j.agents) || []).filter(function (x) { return x.ext; });
        return '<li class="' + esc(o.status) + '" style="--c:' + esc(a ? a.color : "#C9A24B") + '"><div class="ao-t"><b>' + esc(o.title) + '</b><small>' + esc(nm(a)) + (to ? " → " + esc(nm(to)) : "") + (o.repo ? " · " + esc(o.repo) : "") + " · " + esc(t(o.priority)) + " · " + esc(t(o.status === "open" ? "open" : o.status === "working" ? "working" : "closed")) + "</small></div>" +
          '<details><summary>…</summary><p>' + esc(o.details).replace(/\n/g, "<br>") + "</p></details>" +
          (o.result && (o.result.text || o.result.url) ? '<details open class="ao-r"><summary>' + esc(t("result")) + '</summary><p>' + esc(o.result.text || "").replace(/\n/g, "<br>") + (o.result.url ? '<br><a href="' + esc(o.result.url) + '" target="_blank" rel="noopener">↗ ' + esc(o.result.url) + "</a>" : "") + "</p></details>" : "") +
          (o.status === "open" && exts.length ? '<div class="ao-s"><select data-to="' + esc(o.id) + '"><option value="">' + esc(t("sendTo")) + "</option>" + exts.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === o.assignee ? " selected" : "") + ">" + esc(nm(x)) + "</option>"; }).join("") + '</select><button type="button" data-o="send" data-id="' + esc(o.id) + '">' + esc(t("send2")) + "</button></div>" : "") +
          '<div class="ao-b"><button type="button" data-o="copy" data-id="' + esc(o.id) + '">' + esc(t("copy")) + '</button><a href="https://claude.ai/code" target="_blank" rel="noopener">' + esc(t("startCC")) + " ↗</a>" +
          '<button type="button" data-o="' + (o.status === "open" ? "done" : "open") + '" data-id="' + esc(o.id) + '">' + esc(t(o.status === "open" ? "done" : "reopen")) + '</button><button type="button" data-o="delete" data-id="' + esc(o.id) + '">' + esc(t("del")) + "</button></div></li>";
      }).join("") + "</ul>" : '<p class="muted">' + esc(t("noOrders")) + "</p>");
    };
    box.onclick = function (e) {
      var b = e.target.closest("[data-o]");
      if (!b) return;
      var o = cache.orders.find(function (x) { return x.id === b.dataset.id; });
      if (!o) return;
      if (b.dataset.o === "copy") {
        var done = function () { b.textContent = t("copied"); setTimeout(function () { b.textContent = t("copy"); }, 1500); };
        if (navigator.clipboard) navigator.clipboard.writeText(orderText(o)).then(done, function () { prompt("", orderText(o)); });
        else prompt("", orderText(o));
        return;
      }
      if (b.dataset.o === "send") {
        var sel = box.querySelector('[data-to="' + o.id + '"]');
        if (!sel || !sel.value) return;
        b.disabled = true; b.textContent = t("sending");
        return api("/api/orders", { op: "send", id: o.id, to: sel.value }).then(function (j) {
          if (j.ok) { cache.orders = j.orders; draw(cache); if (onDone) onDone(); }
          else { b.disabled = false; b.textContent = t("send2"); alert(T[j.error] ? t(j.error) : t("err")); }
        });
      }
      if (b.dataset.o === "delete" && !confirm(t("del") + "?")) return;
      api("/api/orders", { op: b.dataset.o, id: o.id }).then(function (j) { if (j.ok) { cache.orders = j.orders; draw(cache); if (onDone) onDone(); } });
    };
    if (cache) draw(cache);
    return list().then(draw);
  }

  window.AmeerChat = { open: open, close: close, orders: orders, list: list, isOpen: function () { return !!(el && !el.hidden); } };
})();
