// "Agents from outside" in the Agents tab of ameer.albushra.app: add Manus,
// ChatGPT, Gemini or any other agent, see its key once, rotate or remove it.
// Talks only to the owner-locked /api/ext (worker/external.js).
(function () {
  "use strict";
  var L = function () { return document.documentElement.lang === "en" ? 1 : 0; };
  var T = {
    title: ["وكلاء من الخارج", "Agents from outside"],
    hint: ["كل وكيل يأخذ مكتبًا في المقر ومفتاحًا خاصًا به. ChatGPT وGemini وManus يعملون بمفاتيحهم في أسرار GitHub، وأي وكيل آخر يتصل بنفسه بمفتاحه عبر MCP أو الـ API.", "Each agent gets a desk in the HQ and its own key. ChatGPT, Gemini and Manus run on their keys in GitHub secrets; any other agent connects itself with its key over MCP or the API."],
    add: ["أضف وكيلًا", "Add agent"], name: ["الاسم", "Name"], model: ["النموذج (اختياري)", "Model (optional)"], kind: ["الشخصية", "Character"],
    man: ["رجل", "Man"], woman: ["امرأة", "Woman"], provider: ["طريقة الربط", "Connection"],
    p_manus: ["Manus (بمفتاح Manus)", "Manus (Manus key)"], p_openai: ["ChatGPT (بمفتاح OpenAI)", "ChatGPT (OpenAI key)"], p_gemini: ["Gemini (بمفتاح Google)", "Gemini (Google key)"], p_key: ["وكيل آخر يتصل بمفتاحه (MCP / API)", "Other agent with its own key (MCP / API)"],
    role: ["مهمته", "Responsibility"], rolePh: ["ما العمل الذي يختص به؟ مثال: تصميم الصور", "What is it responsible for? e.g. image design"], noRole: ["بلا مهمة: لن تصله أوامر تلقائيًا", "No responsibility: gets no orders automatically"], save: ["حفظ المهمة", "Save"], saved: ["حُفظت ✓", "Saved ✓"],
    ready: ["جاهز", "ready"], needs: ["يحتاج السر", "needs secret"], keyOnce: ["انسخ المفتاح الآن، لن يظهر مرة أخرى.", "Copy the key now; it won't be shown again."],
    copy: ["نسخ", "Copy"], copied: ["نُسخ ✓", "Copied ✓"], rotate: ["مفتاح جديد", "New key"], del: ["حذف", "Delete"], rotateQ: ["إلغاء المفتاح الحالي وإنشاء مفتاح جديد؟", "Revoke the current key and create a new one?"],
    delQ: ["حذف هذا الوكيل ومكتبه ومفتاحه؟", "Delete this agent, its desk and its key?"], seen: ["آخر اتصال", "Last seen"], never: ["لم يتصل بعد", "never"],
    mcp: ["رابط MCP (للتطبيقات التي تضيف موصّلًا بالرابط فقط)", "MCP link (for apps that add a connector by URL only)"], mcpH: ["رابط MCP مع ترويسة Authorization: Bearer", "MCP URL with an Authorization: Bearer header"],
    api: ["الـ API", "API"], secretFor: ["أضف في GitHub السر", "Add the GitHub secret"], close: ["تم", "Done"],
    reload: ["يظهر مكتبه في المقر بعد تحديث الصفحة.", "The desk appears in the HQ after a reload."],
  };
  var t = function (k) { return (T[k] || [k, k])[L()]; };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var SECRET = { openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY", manus: "MANUS_API_KEY" };
  var LABEL = { openai: "ChatGPT", gemini: "Gemini", manus: "Manus", key: "MCP / API" };
  var api = function (body) {
    return fetch("/api/ext", body ? { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-ameer": "1" }, body: JSON.stringify(body) } : { cache: "no-store", credentials: "same-origin" })
      .then(function (r) { return r.json(); }).catch(function () { return { ok: false }; });
  };
  var box, data, fresh = null, onChange = null;
  function ago(iso) { try { return new Date(iso).toLocaleString(L() ? "en-GB" : "ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); } catch (e) { return iso; } }
  function keyPanel(k) {
    var a = k.agent, mcp = data.endpoints.mcp;
    var rows = '<div class="ext-key"><b>' + esc(a.name) + "</b><p class=\"warn\">" + esc(t("keyOnce")) + "</p>" +
      line("Key", k.key) + line(t("mcp"), mcp + "/" + k.key) + line(t("mcpH"), mcp) + line(t("api"), data.endpoints.api + "/orders");
    if (SECRET[a.provider]) rows += "<p>" + esc(t("secretFor")) + ' <code dir="ltr">' + SECRET[a.provider] + "</code>" + (data.providers[a.provider] ? " ✓" : "") + "</p>";
    return rows + '<p class="muted">' + esc(t("reload")) + '</p><button type="button" class="btn" data-x="closekey">' + esc(t("close")) + "</button></div>";
  }
  function line(label, v) {
    return '<label class="ext-l"><span>' + esc(label) + '</span><span class="ext-v"><code dir="ltr">' + esc(v) + '</code><button type="button" class="btn" data-copy="' + esc(v) + '">' + esc(t("copy")) + "</button></span></label>";
  }
  function draw() {
    if (!box || !data) return;
    var prov = Object.keys(LABEL).filter(function (p) { return p !== "key"; }).map(function (p) { return '<span class="pill ' + (data.providers[p] ? "ok" : "") + '">' + LABEL[p] + " · " + esc(data.providers[p] ? t("ready") : t("needs")) + "</span>"; }).join("");
    box.innerHTML = '<h2 class="sec"><span>' + esc(t("title")) + '</span></h2><p class="muted agents-hint">' + esc(t("hint")) + '</p><div class="ext-prov">' + prov + "</div>" +
      (fresh ? keyPanel(fresh) : "") +
      '<div class="ext-list">' + data.agents.map(function (a) {
        return '<div class="card agent" style="--c:' + esc(a.color) + '"><span class="av">' + esc(a.name.charAt(0)) + '</span><div class="ag-t"><b>' + esc(a.name) + "</b><small>" + esc(LABEL[a.provider]) + (a.model ? " · " + esc(a.model) : "") + " · " + esc(t("seen")) + ": " + esc(a.lastSeen ? ago(a.lastSeen) : t("never")) + "</small>" +
          (a.status && a.status.text ? '<em class="ag-r">' + esc(a.status.text) + "</em>" : "") + '</div><label class="ext-role"><span>' + esc(a.role ? t("role") : t("noRole")) + '</span><textarea rows="2" maxlength="400" data-role="' + esc(a.id) + '" placeholder="' + esc(t("rolePh")) + '">' + esc(a.role) + '</textarea></label><button type="button" class="btn ghost" data-x="role" data-id="' + esc(a.id) + '">' + esc(t("save")) + '</button><button type="button" class="btn" data-chat="' + esc(a.id) + '">' + esc(L() ? "Talk" : "تحدّث") + '</button><button type="button" class="btn ghost" data-x="rotate" data-id="' + esc(a.id) + '">' + esc(t("rotate")) + '</button><button type="button" class="btn ghost" data-x="delete" data-id="' + esc(a.id) + '">' + esc(t("del")) + "</button></div>";
      }).join("") + "</div>" +
      '<form class="card ext-form" id="ext-form"><b>' + esc(t("add")) + "</b>" +
      '<label>' + esc(t("provider")) + '<select name="provider">' + ["manus", "openai", "gemini", "key"].map(function (p) { return '<option value="' + p + '">' + esc(t("p_" + p)) + "</option>"; }).join("") + "</select></label>" +
      '<label>' + esc(t("name")) + '<input name="name" maxlength="40" placeholder="Manus"></label>' +
      '<label>' + esc(t("role")) + '<input name="role" maxlength="400" placeholder="' + esc(t("rolePh")) + '"></label>' +
      '<label>' + esc(t("model")) + '<input name="model" maxlength="80" dir="ltr"></label>' +
      '<label>' + esc(t("kind")) + '<select name="kind"><option value="man">' + esc(t("man")) + '</option><option value="woman">' + esc(t("woman")) + "</option></select></label>" +
      '<button class="btn" type="submit">' + esc(t("add")) + "</button></form>";
    var f = box.querySelector("#ext-form");
    f.provider.onchange = function () { f.name.placeholder = LABEL[f.provider.value] === "MCP / API" ? "Instinct, Muse, Cue…" : LABEL[f.provider.value]; };
    f.onsubmit = function (e) {
      e.preventDefault();
      api({ op: "create", provider: f.provider.value, name: f.name.value || (f.provider.value === "key" ? "" : LABEL[f.provider.value]), role: f.role.value, model: f.model.value, kind: f.kind.value }).then(function (j) {
        if (j.ok) { fresh = j; load(); if (onChange) onChange(); }
      });
    };
  }
  function load() { return api().then(function (j) { if (j.ok) { data = j; draw(); } }); }
  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy]");
    if (c) {
      var v = c.dataset.copy, done = function () { c.textContent = t("copied"); setTimeout(function () { c.textContent = t("copy"); }, 1500); };
      if (navigator.clipboard) navigator.clipboard.writeText(v).then(done, function () { prompt("", v); }); else prompt("", v);
      return;
    }
    var b = e.target.closest("[data-x]");
    if (!b || !box || !box.contains(b)) return;
    if (b.dataset.x === "closekey") { fresh = null; return draw(); }
    if (b.dataset.x === "role") {
      return api({ op: "update", id: b.dataset.id, role: box.querySelector('[data-role="' + b.dataset.id + '"]').value }).then(function (j) {
        if (!j.ok) return;
        data.agents = data.agents.map(function (a) { return a.id === j.agent.id ? j.agent : a; });
        b.textContent = t("saved"); setTimeout(function () { b.textContent = t("save"); }, 1500);
      });
    }
    if (b.dataset.x === "rotate" && confirm(t("rotateQ"))) api({ op: "rotate", id: b.dataset.id }).then(function (j) { if (j.ok) { fresh = j; load(); } });
    if (b.dataset.x === "delete" && confirm(t("delQ"))) api({ op: "delete", id: b.dataset.id }).then(function () { load(); if (onChange) onChange(); });
  });
  window.AmeerExt = { render: function (el, cb) { box = el; onChange = cb; draw(); return load(); } };
})();
