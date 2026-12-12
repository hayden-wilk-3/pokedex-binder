import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };

  // VITE_BLANK_STARTER=true builds a fresh, unedited starter binder for sharing:
  // the personal seed module (and every card photo it imports) is swapped for an empty one,
  // so none of your cards ship in that build.
  const blankStarter = String(env.VITE_BLANK_STARTER).toLowerCase() === "true";

  // "/" for Vercel/Netlify/a custom domain, "/<repo-name>/" for GitHub Pages project sites.
  let base = env.BASE_PATH || "/";
  if (!base.startsWith("/")) base = "/" + base;
  if (!base.endsWith("/")) base += "/";

  const appName = blankStarter ? "Pokédex Binder" : "Pokédex Collector's Binder";

  return {
    base,
    resolve: {
      alias: {
        "@seed": fileURLToPath(
          new URL(blankStarter ? "./src/data/emptySeed.js" : "./src/data/initialCards.js", import.meta.url)
        ),
      },
    },
    define: {
      __BLANK_STARTER__: JSON.stringify(blankStarter),
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version || "1.0.0"),
    },
    plugins: [
      react(),
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: false,
        includeAssets: ["icons/favicon-64.png", "icons/apple-touch-icon.png"],
        manifest: {
          id: base,
          name: appName,
          short_name: "Pokédex",
          description: "A pocket binder for cataloguing Pokémon TCG cards, conditions and estimated values. Works offline.",
          lang: "en",
          start_url: base,
          scope: base,
          display: "standalone",
          display_override: ["standalone", "minimal-ui"],
          orientation: "any",
          background_color: "#e9e4dc",
          theme_color: "#a3201f",
          categories: ["lifestyle", "utilities", "entertainment"],
          icons: [
            { src: "icons/pwa-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
            { src: "icons/pwa-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
            { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          // Precache the app shell, icons and every bundled card photo so the binder opens offline.
          globPatterns: ["**/*.{js,css,html,png,jpg,jpeg,svg,webp,ico,webmanifest}"],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: "index.html",
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
        devOptions: { enabled: false },
      }),
    ],
    build: {
      target: "es2019",
      chunkSizeWarningLimit: 900,
    },
  };
});
