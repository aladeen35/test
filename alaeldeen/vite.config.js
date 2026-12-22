import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// base "./" keeps every URL relative, so the built site works from any sub-folder
// (e.g. GitHub Pages at /test/alaeldeen/dist/).
// `vite build --mode app` builds the Android app into dist-app/ (tools-first shell, no preloader,
// no web fonts from Google, no service worker).
export default defineConfig(({ mode }) => {
  const app = mode === "app";
  return {
    base: "./",
    plugins: [
      tailwindcss(),
      app && {
        name: "app-html",
        transformIndexHtml(html) {
          return html
            .replace(/<div id="preloader"[\s\S]*?000<\/div><\/div><\/div>\n?/, "")
            .replace(/<link rel="preconnect"[^>]*>\n?/g, "")
            .replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>\n?/, "")
            .replace(/<link rel="manifest"[^>]*>\n?/, "")
            .replace(/<link rel="preload" as="image" href="assets\/headshot\.webp"[^>]*>\n?/, "")
            .replace('<meta name="theme-color" content="#171717">', '<meta name="theme-color" content="#121212">');
        },
      },
    ].filter(Boolean),
    build: {
      outDir: app ? "dist-app" : "dist",
      emptyOutDir: true,
      target: "es2020",
      chunkSizeWarningLimit: 900,
    },
  };
});
