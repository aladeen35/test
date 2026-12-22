// Runs before first paint: decides whether to show the opening splash
// (installed app start, or first visit), and applies the saved theme.
(function () {
  var d = document.documentElement;
  try {
    var l = (document.cookie.match(/(?:^|; )bm_lang=(en|ar)/) || [])[1] || localStorage.getItem("bm_lang");
    if (l === "en" && d.lang !== "en") { d.lang = "en"; d.dir = "ltr"; }
    var t = localStorage.getItem("bm_theme");
    if (t) d.setAttribute("data-theme", t);
    var standalone = matchMedia("(display-mode: standalone)").matches;
    var first = !localStorage.getItem("bm_seen");
    var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!sessionStorage.getItem("bm_splash") && (standalone || first) && !calm) {
      d.classList.add("splashing");
      sessionStorage.setItem("bm_splash", "1");
      setTimeout(function () { d.classList.add("splash-out"); }, 1900);
      setTimeout(function () { d.classList.remove("splashing", "splash-out"); }, 2500);
    }
  } catch (e) {}
})();
