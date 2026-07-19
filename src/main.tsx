import React from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./app/App";
import { AppProviders } from "./app/providers";
import "./styles.css";

registerSW({
  immediate: true,
  onOfflineReady() {
    window.dispatchEvent(new CustomEvent("pwa-status", { detail: "offline-ready" }));
  },
  onNeedRefresh() {
    window.dispatchEvent(new CustomEvent("pwa-status", { detail: "need-refresh" }));
  },
});

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </React.StrictMode>,
);
