// The task board of the dashboard: every work order in four clear columns, with
// what needs the owner first, a filter per agent, a quick "new task" form and the
// owner's own notes under it. Reads /api/agents, writes /api/orders.
(function () {
  "use strict";
  var L = function () { return document.documentElement.lang === "en" ? 1 : 0; };
  var T = {
    you: ["تنتظرك", "Waiting for you"], todo: ["في الانتظار", "Queued"], doing: ["قيد التنفيذ", "In progress"], done: ["منجزة", "Done"],
    youH: ["تحتاج قرارًا أو ضغطة منك", "Needs a decision or a tap from you"], todoH: ["سيبدأ بها الوكيل عند فحصه القادم", "The agent starts at its next check"], doingH: ["يعمل عليها وكيل الآن", "An agent is on it"], doneH: ["آخر ما اكتمل", "Latest finished"],
    empty: ["لا شيء هنا", "Nothing here"], all: ["كل الوكلاء", "All agents"], add: ["مهمة جديدة", "New task"], title: ["ما المطلوب؟", "What is needed?"], details: ["تفاصيل (اختياري)", "Details (optional)"], forA: ["لأي منتج؟", "Which product?"], who: ["من ينفّذها؟", "Who does it?"],
    pr: ["الأولوية", "Priority"], high: ["عاجلة", "High"], normal: ["عادية", "Normal"], low: ["منخفضة", "Low"], save: ["أضف المهمة", "Add task"], pickWho: ["اختر من ينفّذها", "Choose who does it"], send: ["أرسل", "Send"], sending: ["جارٍ الإرسال…", "Sending…"],
    markDone: ["تمّت", "Done"], reopen: ["أعد فتحها", "Reopen"], del: ["حذف", "Delete"], copy: ["نسخ", "Copy"], copied: ["نُسخت ✓", "Copied ✓"], result: ["النتيجة", "Result"], msg: ["رسالة", "Message"], meeting: ["اجتماع", "Meeting"], fail: ["تعذّر، حاول مرة أخرى", "Failed, try again"], down: ["الموقع متوقف", "Site is down"], ci: ["آخر نشر فاشل", "Last deploy failed"], openL: ["افتح", "Open"], au_no_token: ["أضف السر AUTOMATION_GH_TOKEN لتتحدث الأخبار واللوحة في موعدها", "Add the AUTOMATION_GH_TOKEN secret so the news and this dashboard refresh on time"], au_bad_token: ["رمز GitHub للتحديث التلقائي مرفوض أو انتهى، أنشئ رمزًا جديدًا", "The GitHub token for automatic refresh is rejected or expired; create a new one"], au_failed: ["تعذّر تشغيل التحديث التلقائي، سيُعاد خلال دقائق", "Automatic refresh failed; it retries in minutes"], needKey: ["هذا الوكيل ينتظر مفتاحه", "This agent needs its key"], blocked: ["متوقف وينتظرك", "Blocked, waiting for you"],
  };
  var t = function (k) { return (T[k] || [k, k])[L()]; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var nm = function (a) { return a ? a.name[L() ? "en" : "ar"] : ""; };
  function ago(iso) { var s = (Date.now() - new Date(iso)) / 1000, f = new Intl.RelativeTimeFormat(L() ? "en" : "ar", { numeric: "auto" }); return s < 3600 ? f.format(-Math.max(1, Math.round(s / 60)), "minute") : s < 86400 ? f.format(-Math.round(s / 3600), "hour") : f.format(-Math.round(s / 86400), "day"); }
  var post = function (b) { return fetch("/api/orders", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-ameer": "1" }, body: JSON.stringify(b) }).then(function (r) { return r.json(); }).catch(function () { return { ok: false }; }); };

  var box, data = null, snap = {}, filter = "", col = "", open = {}, form = false, onChange = null;
  var ag = function (id) { return data.agents.find(function (a) { return a.id === id; }); };
  function logo(a) { return !a ? "" : a.logo ? '<img src="' + esc(a.logo) + '" alt="">' : '<i style="--c:' + esc(a.color) + '">' + esc(nm(a).replace(/^ال/, "").charAt(0)) + "</i>"; }
  function columnOf(o) {
    if (o.status === "done") return "done";
    if (o.status === "working") return "doing";
    var w = o.assignee && ag(o.assignee);
    return w && w.provider === "key" ? "todo" : "you"; // nobody assigned, or a paid service waiting for Send
  }
  function alerts() {
    var out = [], repos = ((snap.github || {}).repos) || [];
    data.agents.forEach(function (a) {
      if (a.ext) { if (a.status && a.status.state === "blocked" && Date.now() - new Date(a.status.at) < 864e5) out.push({ a: a, text: a.status.text || t("blocked"), chat: a.id }); return; }
      var s = (snap.sites || []).find(function (x) { return x.id === a.app; }), r = repos.find(function (x) { return x.name === a.repo; }), c = r && (r.runs || [])[0];
      if (s && !s.ok) out.push({ a: a, text: t("down"), url: s.url });
      if (c && c.status === "completed" && ["failure", "timed_out", "startup_failure"].indexOf(c.conclusion) >= 0) out.push({ a: a, text: t("ci") + " · " + r.name, url: c.url || r.url });
    });
    var au = snap.automation;
    if (au && !au.ok) out.unshift({ a: ag("news"), text: t("au_" + au.reason), url: au.reason === "failed" ? "https://github.com/aladeen35/albushra-news/actions" : au.reason === "bad_token" ? "https://github.com/settings/personal-access-tokens" : "https://github.com/aladeen35/test/settings/secrets/actions" });
    return out;
  }
  function card(o, c) {
    var a = ag(o.agent), w = o.assignee && ag(o.assignee), exp = open[o.id], workers = data.agents.filter(function (x) { return x.ext; });
    return '<li class="tcard p-' + esc(o.priority) + '" style="--c:' + esc(a ? a.color : "#C9A24B") + '"><button type="button" class="thead" data-exp="' + esc(o.id) + '" aria-expanded="' + !!exp + '"><span class="tl">' + logo(a) + '</span><span class="tt"><b>' + esc(o.title) + "</b><small>" + esc(nm(a)) + (w ? " ← " + esc(nm(w)) : "") + " · " + esc(ago((o.result && o.result.at) || o.at)) + "</small></span>" +
      (o.priority === "high" && c !== "done" ? '<em class="hot">' + esc(t("high")) + "</em>" : "") + (o.kind === "message" ? '<em>' + esc(t("msg")) + "</em>" : "") + "</button>" +
      (c === "you" ? '<div class="tact"><select data-to="' + esc(o.id) + '" aria-label="' + esc(t("pickWho")) + '"><option value="">' + esc(t("pickWho")) + "</option>" + workers.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x.id === o.assignee ? " selected" : "") + ">" + esc(nm(x)) + "</option>"; }).join("") + '</select><button type="button" class="tgo" data-t="send" data-id="' + esc(o.id) + '">' + esc(t("send")) + "</button></div>" : "") +
      (exp ? '<div class="tbody">' + (o.details ? "<p>" + esc(o.details).replace(/\n/g, "<br>") + "</p>" : "") + (o.result && (o.result.text || o.result.url) ? '<div class="tres"><b>' + esc(t("result")) + "</b><p>" + esc(o.result.text).replace(/\n/g, "<br>") + (o.result.url ? '<br><a href="' + esc(o.result.url) + '" target="_blank" rel="noopener">' + esc(t("openL")) + " ↗</a>" : "") + "</p></div>" : "") +
        '<div class="tbtns"><button type="button" data-t="' + (c === "done" ? "open" : "done") + '" data-id="' + esc(o.id) + '">' + esc(t(c === "done" ? "reopen" : "markDone")) + '</button><button type="button" data-t="copy" data-id="' + esc(o.id) + '">' + esc(t("copy")) + '</button><button type="button" class="del" data-t="delete" data-id="' + esc(o.id) + '">' + esc(t("del")) + "</button></div></div>" : "") + "</li>";
  }
  function draw() {
    if (!box || !data) return;
    var items = data.orders.filter(function (o) { return o.kind !== "meeting" && (!filter || o.agent === filter) && !(o.kind === "message" && o.status === "done"); });
    var al = alerts().filter(function (x) { return !filter || x.a.id === filter; });
    var cols = { you: [], todo: [], doing: [], done: [] }, rank = { high: 0, normal: 1, low: 2 };
    items.forEach(function (o) { cols[columnOf(o)].push(o); });
    ["you", "todo", "doing"].forEach(function (k) { cols[k].sort(function (a, b) { return rank[a.priority] - rank[b.priority] || new Date(a.at) - new Date(b.at); }); });
    cols.done.sort(function (a, b) { return new Date((b.result && b.result.at) || b.at) - new Date((a.result && a.result.at) || a.at); });
    var n = { you: cols.you.length + al.length, todo: cols.todo.length, doing: cols.doing.length, done: cols.done.length };
    if (!col) col = n.you ? "you" : n.doing ? "doing" : "todo";
    var prod = data.agents.filter(function (a) { return !a.ext; });
    box.innerHTML = '<div class="tbar"><button type="button" class="tnew" data-t="form" aria-expanded="' + form + '">+ ' + esc(t("add")) + '</button><div class="tfil" role="toolbar"><button type="button" data-f="" class="' + (filter ? "" : "on") + '">' + esc(t("all")) + "</button>" + prod.map(function (a) { return '<button type="button" data-f="' + esc(a.id) + '" class="' + (filter === a.id ? "on" : "") + '" title="' + esc(nm(a)) + '" aria-label="' + esc(nm(a)) + '">' + logo(a) + "</button>"; }).join("") + "</div></div>" +
      (form ? '<form class="card tform" id="tform"><label>' + esc(t("title")) + '<input name="title" maxlength="200" required></label><label>' + esc(t("details")) + '<textarea name="details" rows="3" maxlength="4000"></textarea></label><div class="trow"><label>' + esc(t("forA")) + '<select name="agent">' + prod.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === filter ? " selected" : "") + ">" + esc(nm(a)) + "</option>"; }).join("") + "</select></label><label>" + esc(t("who")) + '<select name="to">' + data.agents.filter(function (a) { return a.ext; }).map(function (a) { return '<option value="' + esc(a.id) + '">' + esc(nm(a)) + "</option>"; }).join("") + '<option value="">—</option></select></label><label>' + esc(t("pr")) + '<select name="priority"><option value="normal">' + esc(t("normal")) + '</option><option value="high">' + esc(t("high")) + '</option><option value="low">' + esc(t("low")) + '</option></select></label></div><button class="btn" type="submit">' + esc(t("save")) + "</button></form>" : "") +
      '<div class="ttabs" role="tablist">' + ["you", "todo", "doing", "done"].map(function (k) { return '<button type="button" role="tab" class="k-' + k + '" data-col="' + k + '" aria-selected="' + (col === k) + '"><b class="num">' + n[k] + "</b>" + esc(t(k)) + "</button>"; }).join("") + "</div>" +
      '<div class="tcols">' + ["you", "todo", "doing", "done"].map(function (k) {
        return '<section class="tcol k-' + k + (col === k ? " on" : "") + '"><h3>' + esc(t(k)) + ' <span class="num">' + n[k] + "</span><small>" + esc(t(k + "H")) + "</small></h3><ul>" +
          (k === "you" ? al.map(function (x) { return '<li class="tcard alert" style="--c:#ff4d6d"><a class="thead" ' + (x.url ? 'href="' + esc(x.url) + '" target="_blank" rel="noopener"' : 'href="#agents" data-chat="' + esc(x.chat) + '"') + '><span class="tl">' + logo(x.a) + '</span><span class="tt"><b>' + esc(x.text) + "</b><small>" + esc(nm(x.a)) + "</small></span><em class=\"hot\">" + esc(t("openL")) + "</em></a></li>"; }).join("") : "") +
          cols[k].slice(0, k === "done" ? 20 : 100).map(function (o) { return card(o, k); }).join("") + (n[k] ? "" : '<li class="tempty">' + esc(t("empty")) + "</li>") + "</ul></section>";
      }).join("") + "</div>";
    var f = box.querySelector("#tform");
    if (f) f.onsubmit = function (e) {
      e.preventDefault();
      post({ op: "create", title: f.title.value, details: f.details.value, agent: f.agent.value, to: f.to.value, priority: f.priority.value }).then(function (j) { if (!j.ok) return alert(t("fail")); data.orders = j.orders; form = false; col = ""; draw(); if (onChange) onChange(); });
    };
  }
  document.addEventListener("click", function (e) {
    if (!box || !box.contains(e.target) || !data) return;
    var q = function (s) { return e.target.closest(s); }, b;
    if ((b = q("[data-f]"))) { filter = b.dataset.f; return draw(); }
    if ((b = q("[data-col]"))) { col = b.dataset.col; return draw(); }
    if ((b = q("[data-exp]"))) { open[b.dataset.exp] = !open[b.dataset.exp]; return draw(); }
    if (!(b = q("[data-t]"))) return;
    var k = b.dataset.t, o = data.orders.find(function (x) { return x.id === b.dataset.id; });
    if (k === "form") { form = !form; return draw(); }
    if (!o) return;
    if (k === "copy") { navigator.clipboard.writeText((o.repo ? "Repository: aladeen35/" + o.repo + "\n\n" : "") + o.title + "\n\n" + (o.details || "")).then(function () { b.textContent = t("copied"); }); return; }
    if (k === "delete" && !confirm(t("del") + "?")) return;
    var body = { op: k, id: o.id };
    if (k === "send") { body.to = box.querySelector('[data-to="' + o.id + '"]').value; if (!body.to) return; b.disabled = true; b.textContent = t("sending"); }
    post(body).then(function (j) {
      if (!j.ok) { alert(j.error === "provider_not_configured" ? t("needKey") : t("fail")); return draw(); }
      data.orders = j.orders; draw(); if (onChange) onChange();
    });
  });
  function load() { return fetch("/api/agents", { cache: "no-store", credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) { if (j.ok) { data = j; if (!(form && box && box.contains(document.activeElement))) draw(); } return j; }).catch(function () {}); }
  window.AmeerTasks = {
    render: function (el, s, cb) { box = el; snap = s || {}; onChange = cb; draw(); return load(); },
    count: function () { return data ? alerts().length + data.orders.filter(function (o) { return o.kind !== "meeting" && columnOf(o) === "you"; }).length : 0; },
  };
})();
