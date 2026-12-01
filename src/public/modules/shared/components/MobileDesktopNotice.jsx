import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Desktop } from "@phosphor-icons/react";

const EXIT_DURATION_MS = 660;
const FONT_READY_TIMEOUT_MS = 280;

const COPY = {
  zh: {
    title: "用电脑获得最佳体验",
    action: "继续浏览",
  },
  ja: {
    title: "パソコンでの閲覧をおすすめします",
    action: "このまま見る",
  },
};

export function MobileDesktopNotice({ language = "zh", onDismiss }) {
  const [ready, setReady] = useState(false);
  const [closing, setClosing] = useState(false);
  const timerRef = useRef(null);
  const copy = COPY[language === "ja" ? "ja" : "zh"];

  useLayoutEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const reveal = () => {
      if (!active) return;
      setReady(true);
    };
    const fallbackTimer = window.setTimeout(reveal, FONT_READY_TIMEOUT_MS);
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        window.clearTimeout(fallbackTimer);
        window.requestAnimationFrame(reveal);
      }).catch(reveal);
    } else {
      window.requestAnimationFrame(reveal);
    }

    return () => {
      active = false;
      window.clearTimeout(fallbackTimer);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const dismiss = () => {
    if (closing) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      onDismiss?.();
      return;
    }
    setClosing(true);
    timerRef.current = window.setTimeout(() => onDismiss?.(), EXIT_DURATION_MS);
  };

  return (
    <div
      className={`mobile-desktop-notice${ready ? " is-ready" : ""}${closing ? " is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-desktop-notice-title"
    >
      <span className="mobile-desktop-notice__curtain mobile-desktop-notice__curtain--top" aria-hidden="true" />
      <span className="mobile-desktop-notice__curtain mobile-desktop-notice__curtain--bottom" aria-hidden="true" />
      <div className="mobile-desktop-notice__content">
        <Desktop className="mobile-desktop-notice__icon" size={34} weight="thin" aria-hidden="true" />
        <h1 id="mobile-desktop-notice-title" className="mobile-desktop-notice__title">{copy.title}</h1>
        <button type="button" className="mobile-desktop-notice__action" data-ui-sound="select" onClick={dismiss}>
          {copy.action}
        </button>
      </div>
    </div>
  );
}
