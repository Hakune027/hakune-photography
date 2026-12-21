import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/noto-serif-jp/400.css";
import "@fontsource/noto-serif-jp/500.css";
import "@fontsource/noto-serif-sc/400.css";
import "@fontsource/noto-serif-sc/500.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import { App } from "./App.jsx";
import "./public/styles/index.css";
import "./public/styles/motion.css";
import { setDocumentFavicon } from "./shared/site-assets.js";
import {
  PUBLIC_LANGUAGE_STORAGE_KEY,
  PUBLIC_THEME_MODES,
  PUBLIC_THEME_STORAGE_KEY,
  resolveBaseThemeMode,
  documentLanguage,
  readStoredChoice,
} from "./shared/preferences.js";
import { installDeviceEnvironment } from "./shared/device-environment.js";

setDocumentFavicon("");
installDeviceEnvironment();

const initialLanguage = readStoredChoice(PUBLIC_LANGUAGE_STORAGE_KEY, ["zh", "ja"], "zh");
const initialThemeMode = readStoredChoice(PUBLIC_THEME_STORAGE_KEY, PUBLIC_THEME_MODES, "light");
document.documentElement.lang = documentLanguage(initialLanguage);
document.documentElement.dataset.themeMode = resolveBaseThemeMode(initialThemeMode);
document.documentElement.style.colorScheme = resolveBaseThemeMode(initialThemeMode);
if (initialThemeMode === "glass") document.documentElement.dataset.glassTheme = "true";
else delete document.documentElement.dataset.glassTheme;

function installStableMobileViewportMetrics() {
  const root = document.documentElement;
  let lastViewportWidth = 0;
  let orientationTimer = null;

  const viewportWidth = () => Math.round(window.visualViewport?.width || window.innerWidth || 0);

  const apply = () => {
    const currentWidth = viewportWidth();
    const screenWidth = Number(window.screen?.width) || currentWidth || 390;
    const screenHeight = Number(window.screen?.height) || window.innerHeight || 844;
    const landscape = window.matchMedia?.("(orientation: landscape)")?.matches ?? currentWidth > window.innerHeight;
    const shortSide = Math.min(screenWidth, screenHeight);
    const longSide = Math.max(screenWidth, screenHeight);
    const stableWidth = landscape ? longSide : shortSide;
    const stableHeight = landscape ? shortSide : longSide;

    root.style.setProperty("--stable-viewport-width", `${Math.round(stableWidth)}px`);
    root.style.setProperty("--stable-viewport-height", `${Math.round(stableHeight)}px`);
    lastViewportWidth = currentWidth;
  };

  const handleResize = () => {
    const nextWidth = viewportWidth();
    // Mobile browser toolbars mostly change only the visual viewport height.
    // Ignore those resizes so fixed background geometry does not jump.
    if (Math.abs(nextWidth - lastViewportWidth) < 32) return;
    apply();
  };

  const handleOrientationChange = () => {
    if (orientationTimer !== null) window.clearTimeout(orientationTimer);
    orientationTimer = window.setTimeout(apply, 180);
  };

  apply();
  window.addEventListener("resize", handleResize, { passive: true });
  window.addEventListener("orientationchange", handleOrientationChange, { passive: true });
  window.visualViewport?.addEventListener("resize", handleResize, { passive: true });
}

installStableMobileViewportMetrics();

const wantsStudio = window.location.pathname.startsWith("/studio");

function StudioUnavailable() {
  return (
    <main className="studio-unavailable">
      <p>HAKUNE STUDIO</p>
      <h1>Studio 只在本机开放</h1>
      <a href="/">返回摄影网站</a>
    </main>
  );
}

async function renderApplication() {
  let application = <App />;
  if (wantsStudio) {
    if (import.meta.env.DEV) {
      const { Studio } = await import("./Studio.jsx");
      application = <Studio />;
    } else {
      application = <StudioUnavailable />;
    }
  }

  createRoot(document.getElementById("root")).render(
    <React.StrictMode>{application}</React.StrictMode>,
  );
}

renderApplication();
