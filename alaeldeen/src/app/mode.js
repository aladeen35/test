/* App mode: the Android build (`vite build --mode app`) turns the site into a tools-first app.
   Imported first in main.js so every later script can read window.APP_MODE. */
export const APP_MODE = import.meta.env.MODE === "app";
window.APP_MODE = APP_MODE;
if (APP_MODE) {
  document.documentElement.classList.add("app-mode");
  // bundled fonts: the app must look right offline
  import("@fontsource/ibm-plex-sans-arabic/400.css");
  import("@fontsource/ibm-plex-sans-arabic/500.css");
  import("@fontsource/ibm-plex-sans-arabic/600.css");
  import("@fontsource/ibm-plex-sans-arabic/700.css");
  import("@fontsource/inter/500.css");
  import("@fontsource/inter/700.css");
  import("@fontsource/inter/800.css");
}
