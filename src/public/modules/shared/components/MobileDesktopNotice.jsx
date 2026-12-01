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
  const rootRef = useRef(null);
  const timerRef = useRef(null);
  const copy = COPY[language === "ja" ? "ja" : "zh"];

  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const previousHtmlOverflow = html.style.overflow;
    const previousHtmlOverscroll = html.style.overscrollBehavior;
    const previousBodyOverflow = body.style.overflow;
    const previousBodyOverscroll = body.style.overscrollBehavior;
    const previousBodyPosition = body.style.position;
    const previousBodyTop = body.style.top;
    const previousBodyLeft = body.style.left;
    const previousBodyRight = body.style.right;
    const previousBodyWidth = body.style.width;

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";

    return () => {
      html.style.overflow = previousHtmlOverflow;
      html.style.overscrollBehavior = previousHtmlOverscroll;
      body.style.overflow = previousBodyOverflow;
      body.style.overscrollBehavior = previousBodyOverscroll;
      body.style.position = previousBodyPosition;
      body.style.top = previousBodyTop;
      body.style.left = previousBodyLeft;
      body.style.right = previousBodyRight;
      body.style.width = previousBodyWidth;
      if (scrollY > 0) window.scrollTo(0, scrollY);
    };
  }, []);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) return undefined;
    const preventScroll = (event) => {
      event.preventDefault();
    };
    element.addEventListener("touchmove", preventScroll, { passive: false });
    element.addEventListener("wheel", preventScroll, { passive: false });
    return () => {
      element.removeEventListener("touchmove", preventScroll);
      element.removeEventListener("wheel", preventScroll);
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
      ref={rootRef}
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
