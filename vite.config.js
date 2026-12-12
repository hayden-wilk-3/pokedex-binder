import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };

  // VITE_BLANK_STARTER=true leaves the sample collection out of the build: the seed module
  // (and every card photo it imports) is swapped for an empty one, and the "Preview a sample
  // binder" button is hidden.
  const blankStarter = String(env.VITE_BLANK_STARTER).toLowerCase() === "true";

  // "/" for Vercel/Netlify/a custom domain, "/<repo-name>/" for GitHub Pages project sites.
  let base = env.BASE_PATH || "/";
  if (!base.startsWith("/")) base = "/" + base;
  if (!base.endsWith("/")) base += "/";

  const appName = env.VITE_APP_NAME || "Collector's Binder";
  const htmlTitle = {
    name: "app-name-in-html",
    transformIndexHtml: (html) =>
      html
        .replace(/<title>[^<]*<\/title>/, `<title>${appName.replace(/</g, "&lt;")}</title>`)
        .replace(/(name="apple-mobile-web-app-title" content=")[^"]*"/, `$1${appName.replace(/"/g, "&quot;")}"`),
  };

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
      htmlTitle,
      react(),
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: false,
        includeAssets: ["icons/favicon-64.png", "icons/apple-touch-icon.png"],
        manifest: {
          id: base,
          name: appName,
          short_name: appName.length > 14 ? "Binder" : appName,
          description: "A cloud binder for your Pokémon TCG cards: photos, conditions and estimated values, synced across devices.",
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
          // Precache the app shell and icons. Sample-card photos load on demand and are cached as viewed.
          globPatterns: ["**/*.{js,css,html,png,svg,ico,webmanifest}"],
          runtimeCaching: [
            {
              urlPattern: ({ sameOrigin, url }) => sameOrigin && /\/assets\/.*\.jpg$/.test(url.pathname),
              handler: "CacheFirst",
              options: { cacheName: "sample-photos", expiration: { maxEntries: 120 } },
            },
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: "index.html",
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
        },
        devOptions: { enabled: false },
      }),
    ],
    build: {
      target: "es2019",
      chunkSizeWarningLimit: 1200,
    },
  };
});
