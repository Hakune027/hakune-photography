import { useEffect, useRef } from "react";

let turnstileScriptPromise;

function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-hakune-turnstile="true"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(window.turnstile), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile 加载失败")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.dataset.hakuneTurnstile = "true";
    script.addEventListener("load", () => resolve(window.turnstile), { once: true });
    script.addEventListener("error", () => reject(new Error("Turnstile 加载失败")), { once: true });
    document.head.appendChild(script);
  });

  turnstileScriptPromise = turnstileScriptPromise.catch((error) => {
    turnstileScriptPromise = undefined;
    throw error;
  });

  return turnstileScriptPromise;
}

export function TurnstileWidget({ siteKey, language, onToken, resetKey = 0 }) {
  const hostRef = useRef(null);

  useEffect(() => {
    if (!siteKey || !hostRef.current) return undefined;
    let cancelled = false;
    let widgetId = null;

    loadTurnstileScript()
      .then((turnstile) => {
        if (cancelled || !turnstile || !hostRef.current) return;
        widgetId = turnstile.render(hostRef.current, {
          sitekey: siteKey,
          theme: "auto",
          size: "flexible",
          language: language === "zh" ? "zh-CN" : "ja",
          callback: (token) => onToken(token),
          "expired-callback": () => onToken(""),
          "error-callback": () => onToken(""),
        });
      })
      .catch(() => onToken(""));

    return () => {
      cancelled = true;
      if (widgetId !== null && window.turnstile?.remove) window.turnstile.remove(widgetId);
      if (hostRef.current) hostRef.current.replaceChildren();
    };
  }, [siteKey, language, onToken, resetKey]);

  if (!siteKey) return null;
  return <div className="hakune-turnstile" ref={hostRef} />;
}
