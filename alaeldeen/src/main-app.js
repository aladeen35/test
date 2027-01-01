/* Entry point of the Android app ("Quality Tools"). Built with `vite build --mode app` into dist-app/.
   Shares the content, the tools and the data layer with the website, but has its own design system,
   shell, screens and native bridges. No cinematic engine: native scrolling and light transitions. */
import "./mobile/mode.js"; // first: window.APP_MODE = true

import "@fontsource-variable/readex-pro/index.css";
import "../css/site.css";
import "../css/books.css";
import "../css/tools-extra.css";
import "../css/tools-logs.css";
import "../css/tools-calc.css";
import "../css/tools-plans.css";
import "../css/library.css";
import "../css/assistant.css";
import "../css/book.css";
import "../css/share.css";
import "../css/cloud.css";
import "../css/toolkit.css";
import "./styles/tailwind.css";
import "./mobile/styles/tokens.css";
import "./mobile/styles/base.css";
import "./mobile/styles/shell.css";
import "./mobile/styles/screens.css";
import "./mobile/styles/screens2.css";
import "./mobile/styles/pro.css";

import "./mobile/prefs.js"; // theme before the first paint

import "../js/i18n.js";
import "../js/content.js";
import "../js/dict-extra.js";
import "../js/dict-extra2.js";
import "../js/app.js";
import "./mobile/shell.js"; // app header + MOTION before tools capture helpers
import "../js/tools.js";
import "../js/tools-extra.js";
import "../js/tools-logs.js";
import "../js/tools-calc.js";
import "../js/tools-plans.js";
import "./tools/practical-labels.js";
import "./tools/practical-calc.js";
import "../js/tools-enhance.js";
import "./pages/library.js";
import "./pages/assistant.js";
import "./pages/book.js";
import "./pages/share.js";
import "./pages/cloud.js";
import "./mobile/screens/home.js";
import "./mobile/screens/pro.js";
import "./mobile/screens/more.js";
import "./mobile/screens/settings.js";
import "./mobile/screens/about.js";
import "./mobile/screens/learn.js";
import "./mobile/screens/dictionary.js";
import "./mobile/i18n-app.js";
import { initNative } from "./mobile/native.js";
initNative();
