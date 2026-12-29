/* Shared finishing for every tool (website + app), applied right after a tool draws itself:
   - wide data tables become labelled cards on phones (grids/calendars keep their table shape)
   - the main action row of a form becomes the kit's action bar (sticky in the app) */
(function () {
  "use strict";
  const KEEP = ["al-grid", "sm-cal", "cl-grid", "lg-matrix", "vp-cal", "pp-nut"];
  const cards = (tb) => {
    if (KEEP.some((c) => tb.classList.contains(c))) return;
    const head = tb.tHead && tb.tHead.rows[0];
    if (!head || head.cells.length < 4) return;
    if (!tb.classList.contains("tk-cards")) tb.classList.add("tk-cards");
    const labels = Array.from(head.cells, (c) => (c.querySelector(".sr-only") ? "" : c.textContent.trim()));
    Array.from(tb.tBodies).forEach((b) => Array.from(b.rows).forEach((r) => Array.from(r.cells).forEach((c, i) => {
      if (c.colSpan > 1) return;
      const l = labels[i] || "";
      if (c.dataset.label !== l) c.dataset.label = l;
    })));
  };
  const bar = (b) => {
    const row = b.closest(".row");
    if (!row || row.classList.contains("tk-actions")) return;
    row.classList.add("tk-actions", "no-print"); row.style.marginTop = "";
    // a sticky bar can't leave its grid cell, so lift it out of the field grid
    if (row.parentElement.classList.contains("form")) { row.classList.remove("full"); row.parentElement.after(row); }
  };
  // app: the bar keeps the two main actions; the rest sit in a plain row under it, always visible
  const split = (row) => {
    row.dataset.split = "1";
    const rest = Array.from(row.querySelectorAll(":scope > .btn")).slice(2);
    row.querySelectorAll(":scope > .spacer").forEach((x) => x.remove());
    if (!rest.length) return;
    const more = document.createElement("div"); more.className = "row tk-more no-print"; more.append(...rest); row.after(more);
  };
  const scan = () => {
    if (!/^#\/tools\/./.test(location.hash)) return;
    const app = document.getElementById("app"); if (!app) return;
    app.querySelectorAll(".table-wrap > table.t").forEach(cards);
    app.querySelectorAll('form .row > button.btn-gold[type="submit"]').forEach(bar);
    if (window.APP_MODE) app.querySelectorAll(".tk-actions:not([data-split])").forEach(split);
  };
  const start = () => { const app = document.getElementById("app"); if (app) { new MutationObserver(scan).observe(app, { childList: true, subtree: true }); scan(); } };
  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", start) : start();
})();
