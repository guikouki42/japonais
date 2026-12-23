import { defineConfig, type Plugin } from "vite";
import preact from "@preact/preset-vite";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
// Sur GitHub Pages, le site vit sous /nom-du-depot/ : le déploiement fournit BASE_PATH.
const base = process.env["BASE_PATH"] ?? "/";

/** Politique de sécurité : seulement les fichiers du site. Ajoutée à la construction (le mode dev a besoin de scripts en ligne). */
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'";
const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" },
    { tag: "meta", attrs: { name: "referrer", content: "no-referrer" }, injectTo: "head-prepend" },
  ],
};

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
    __BUILD_COMMIT__: JSON.stringify(process.env["GITHUB_SHA"]?.slice(0, 7) ?? "local"),
  },
  plugins: [
    preact(),
    csp,
    VitePWA({
      registerType: "prompt", // jamais de rechargement en pleine séance (T-DEV-03)
      includeAssets: ["apple-touch-icon.png"],
      manifest: {
        name: "Japonais",
        short_name: "Japonais",
        lang: "fr",
        display: "standalone",
        start_url: base,
        scope: base,
        background_color: "#ffffff",
        theme_color: "#1f3a5f",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { globPatterns: ["**/*.{js,css,html,png,svg,webmanifest}"],
        // La police n'est téléchargée que si elle est affichée, puis reste disponible hors ligne.
        runtimeCaching: [{ urlPattern: ({ request }) => request.destination === "font", handler: "CacheFirst", options: { cacheName: "polices" } }],
      },
    }),
  ],
});
