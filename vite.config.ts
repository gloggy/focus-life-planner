import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// "פוקוס" — a local-first, installable personal-management PWA.
// injectManifest so we own the service worker (src/sw.ts) and can handle
// reminder notification clicks ourselves.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.ts",
      registerType: "autoUpdate",
      injectRegister: false, // registered manually in main.tsx
      manifest: {
        name: "פוקוס — ניהול עצמי",
        short_name: "פוקוס",
        description:
          "משימות, לו״ז, הרגלים ויומן — במקום אחד. עובד גם ללא אינטרנט.",
        lang: "he",
        dir: "rtl",
        theme_color: "#0b0e1a",
        background_color: "#0b0e1a",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        categories: ["productivity", "lifestyle", "health"],
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "icons/maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        shortcuts: [
          { name: "כל המשימות", url: "/#/missions/all" },
          { name: "לו״ז", url: "/#/schedule" },
          { name: "היומן", url: "/#/thoughts?tab=today" },
        ],
      },
      injectManifest: {
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
        // Already injected from the manifest `icons` array; ignore in the glob
        // so each precache URL appears exactly once.
        globIgnores: [
          "icons/icon-192.png",
          "icons/icon-512.png",
          "icons/maskable-512.png",
        ],
      },
      devOptions: {
        enabled: true,
        type: "module",
      },
    }),
  ],
  // Bind to every interface so the phone on the same Wi-Fi can open the dev
  // server at http://<this-machine's-LAN-ip>:5173. Note that plain http on an
  // IP is not a secure context: the service worker, offline mode, install and
  // notifications only work over https (i.e. on the deployed site).
  server: {
    host: true,
    port: 5173,
  },
});
