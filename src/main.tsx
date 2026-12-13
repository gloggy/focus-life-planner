import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/assistant";
import "./styles.css";
import App from "./App";
import { registerSW } from "virtual:pwa-register";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Keep the installed app up to date: when a new build is available the SW
// activates immediately (skipWaiting in sw.ts) and we reload once.
if ("serviceWorker" in navigator) {
  registerSW({
    immediate: true,
    onNeedRefresh() {
      window.location.reload();
    },
  });
}
