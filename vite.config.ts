/// <reference types="vitest" />
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => ({
  // テストでは / を使う。本番と開発は GitHub Pages と同じパスで配信する
  base: mode === "test" ? "/" : "/SystematizingEffort/",
  // 開発中(npm run dev)は /api を bridge に渡す。ポートは bridge の初期値(JUDGE_SPEC 6.1)
  server: {
    proxy: { "/api": "http://127.0.0.1:8787" },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "努力の仕組み化",
        short_name: "仕組み化",
        theme_color: "#2563eb",
        background_color: "#ffffff",
        display: "standalone",
        start_url: "./",
        icons: [
          {
            src: "icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff,woff2}"],
      },
    }),
  ],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test-setup.ts",
    // bridge は別の package.json と設定でテストする。ブラウザ用の設定で動かさないため
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
}));
