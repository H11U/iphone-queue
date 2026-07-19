import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

import { APP_META, LOUDNESS_CONFIG } from "./src/constants/config";

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/*.png", "licenses/*"],
      workbox: {
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{html,js,css,wasm,png,webmanifest}"],
        navigateFallback: "index.html",
        runtimeCaching: [],
      },
      manifest: {
        name: APP_META.name,
        short_name: APP_META.shortName,
        description: APP_META.description,
        id: "/",
        start_url: ".",
        scope: ".",
        display: "standalone",
        orientation: "portrait",
        background_color: "#101518",
        theme_color: "#101518",
        categories: ["music", "utilities"],
        icons: [
          {
            src: "icons/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "icons/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "icons/maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(APP_META.version),
    __ANALYSIS_PROFILE__: JSON.stringify(LOUDNESS_CONFIG.measurementProfileId),
  },
  worker: {
    format: "es",
  },
  test: {
    environment: "jsdom",
    setupFiles: ["tests/setup.ts"],
    exclude: ["node_modules", "dist", "tests/e2e/**"],
    coverage: {
      reporter: ["text", "html"],
    },
  },
});
