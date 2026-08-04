import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import "./styles.css";
import "./motion.css";
import { setDocumentFavicon } from "./site-assets";

setDocumentFavicon("");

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
