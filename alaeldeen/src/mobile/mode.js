/* App mode: the Android build (`vite build --mode app`, entry src/main-app.js) sets
   window.APP_MODE before any other script runs, so every module can tell the app from the website. */
export const APP_MODE = import.meta.env.MODE === "app";
window.APP_MODE = APP_MODE;
if (APP_MODE) document.documentElement.classList.add("app-mode");
