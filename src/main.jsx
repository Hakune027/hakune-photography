import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import "./styles.css";
import "./motion.css";
import { setDocumentFavicon } from "./site-assets";

setDocumentFavicon("");

function readInitialPreference(key, allowed, fallback) {
  try {
    const value = window.localStorage.getItem(key);
    return allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

const initialLanguage = readInitialPreference("hakune-language-v4", ["zh", "ja"], "ja");
const initialThemeMode = readInitialPreference("hakune-theme-mode-v2", ["light", "dark"], "light");
document.documentElement.lang = initialLanguage === "zh" ? "zh-CN" : "ja";
document.documentElement.dataset.themeMode = initialThemeMode;
document.documentElement.style.colorScheme = initialThemeMode;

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
