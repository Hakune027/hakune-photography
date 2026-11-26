import { useEffect, useRef } from "react";
import { useDeviceEnvironment } from "../hooks/useDeviceEnvironment.js";

const LOUPE_MIN_RADIUS = 42;
const LOUPE_MAX_RADIUS = 86;
const LOUPE_FONT_RATIO = 0.88;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalizeLines(lines) {
  if (Array.isArray(lines)) return lines.map((line) => String(line ?? ""));
  return String(lines ?? "").split(/\r?\n/);
}

function renderLines(lines) {
  return lines.map((line, index) => (
    <span key={`${line}-${index}`}>
      {line}
      {index < lines.length - 1 && <br />}
    </span>
  ));
}

export function LoupeTitle({
  as = "h1",
  id,
  lang,
  className = "",
  lines,
  subtitle,
  subtitleTag = "p",
  subtitleClassName = "",
}) {
  const HeadingTag = as;
  const SubtitleTag = subtitleTag;
  const stageRef = useRef(null);
  const { hoverCapable } = useDeviceEnvironment();
  const resolvedLines = normalizeLines(lines);
  const hasSubtitle = Array.isArray(subtitle)
    ? subtitle.some((line) => String(line ?? "").trim().length > 0)
    : String(subtitle ?? "").trim().length > 0;
  const resolvedSubtitleLines = hasSubtitle ? normalizeLines(subtitle) : [];

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof window === "undefined") return undefined;
    if (!hoverCapable || window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches) {
      stage.style.setProperty("--loupe-r", "0px");
      stage.style.setProperty("--loupe-presence", "0");
      return undefined;
    }

    let stageRect = stage.getBoundingClientRect();
    let activeRadius = 64;
    let pointerInside = false;
    let pointerX = stageRect.width * 0.5;
    let pointerY = stageRect.height * 0.5;
    let smoothX = pointerX;
    let smoothY = pointerY;
    let presence = 0;
    let loupeRadius = 0;
    let rafId = null;

    const measure = () => {
      stageRect = stage.getBoundingClientRect();
      const heading = stage.querySelector(".loupe-title__heading");
      const fontSize = heading ? Number.parseFloat(window.getComputedStyle(heading).fontSize) : 0;
      const estimated = Number.isFinite(fontSize) && fontSize > 0
        ? fontSize * LOUPE_FONT_RATIO
        : Math.min(stageRect.width, stageRect.height) * 0.45;
      activeRadius = Math.round(clamp(estimated, LOUPE_MIN_RADIUS, LOUPE_MAX_RADIUS));
      stage.style.setProperty("--loupe-bleed", `${activeRadius + 10}px`);

      const inner = stage.querySelector(".loupe-title__inner");
      if (inner) {
        const stageStyle = window.getComputedStyle(stage);
        inner.style.rowGap = stageStyle.rowGap;
        inner.style.columnGap = stageStyle.columnGap;
      }

      const baseSub = stage.querySelector(":scope > .loupe-title__sub-base");
      const mirrorSub = stage.querySelector(".loupe-title__sub-copy");
      if (baseSub && mirrorSub) {
        const subStyle = window.getComputedStyle(baseSub);
        mirrorSub.style.fontFamily = subStyle.fontFamily;
        mirrorSub.style.fontSize = subStyle.fontSize;
        mirrorSub.style.fontWeight = subStyle.fontWeight;
        mirrorSub.style.lineHeight = subStyle.lineHeight;
        mirrorSub.style.letterSpacing = subStyle.letterSpacing;
        mirrorSub.style.textTransform = subStyle.textTransform;
        mirrorSub.style.marginTop = subStyle.marginTop;
        mirrorSub.style.paddingLeft = subStyle.paddingLeft;
      }
    };

    measure();

    const tick = () => {
      rafId = null;

      smoothX += (pointerX - smoothX) * 0.16;
      smoothY += (pointerY - smoothY) * 0.16;

      const targetPresence = pointerInside ? 1 : 0;
      presence += (targetPresence - presence) * (pointerInside ? 0.12 : 0.085);

      const targetLoupeR = pointerInside ? activeRadius : 0;
      loupeRadius += (targetLoupeR - loupeRadius) * 0.14;

      stage.style.setProperty("--loupe-x", `${smoothX.toFixed(2)}px`);
      stage.style.setProperty("--loupe-y", `${smoothY.toFixed(2)}px`);
      stage.style.setProperty("--loupe-presence", presence.toFixed(3));
      stage.style.setProperty("--loupe-r", `${loupeRadius.toFixed(2)}px`);

      const stillMoving =
        Math.abs(targetPresence - presence) > 0.002 ||
        Math.abs(targetLoupeR - loupeRadius) > 0.15 ||
        (pointerInside && Math.hypot(pointerX - smoothX, pointerY - smoothY) > 0.12);

      if (stillMoving) {
        rafId = window.requestAnimationFrame(tick);
      } else if (!pointerInside) {
        loupeRadius = 0;
        presence = 0;
        stage.style.setProperty("--loupe-r", "0px");
        stage.style.setProperty("--loupe-presence", "0");
      }
    };

    const ensureLoop = () => {
      if (rafId === null) rafId = window.requestAnimationFrame(tick);
    };

    const handlePointerEnter = (event) => {
      if (event.pointerType === "touch") return;
      measure();
      const x = event.clientX - stageRect.left;
      const y = event.clientY - stageRect.top;
      pointerX = x;
      pointerY = y;
      if (presence < 0.04) {
        smoothX = x;
        smoothY = y;
      }
      pointerInside = true;
      ensureLoop();
    };

    const handlePointerMove = (event) => {
      if (event.pointerType === "touch") return;
      pointerX = event.clientX - stageRect.left;
      pointerY = event.clientY - stageRect.top;
      if (!pointerInside) {
        measure();
        pointerInside = true;
      }
      ensureLoop();
    };

    const handlePointerLeave = () => {
      pointerInside = false;
      ensureLoop();
    };

    stage.addEventListener("pointerenter", handlePointerEnter);
    stage.addEventListener("pointermove", handlePointerMove);
    stage.addEventListener("pointerleave", handlePointerLeave);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      stage.removeEventListener("pointerenter", handlePointerEnter);
      stage.removeEventListener("pointermove", handlePointerMove);
      stage.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [hoverCapable]);

  const stageClassName = className ? `loupe-title ${className}` : "loupe-title";
  const baseSubtitleClass = subtitleClassName
    ? `${subtitleClassName} loupe-title__sub-base`
    : "loupe-title__sub-base";
  const mergedSubtitleClass = subtitleClassName
    ? `${subtitleClassName} loupe-title__sub-copy`
    : "loupe-title__sub-copy";

  return (
    <div ref={stageRef} className={stageClassName}>
      <HeadingTag id={id} lang={lang} className="loupe-title__heading">
        {renderLines(resolvedLines)}
      </HeadingTag>
      {hasSubtitle && (
        <SubtitleTag className={baseSubtitleClass}>
          {renderLines(resolvedSubtitleLines)}
        </SubtitleTag>
      )}

      <div className="loupe-title__plane" aria-hidden="true">
        <div className="loupe-title__inner">
          <HeadingTag lang={lang} className="loupe-title__heading loupe-title__copy">
            {renderLines(resolvedLines)}
          </HeadingTag>
          {hasSubtitle && (
            <SubtitleTag className={mergedSubtitleClass}>
              {renderLines(resolvedSubtitleLines)}
            </SubtitleTag>
          )}
        </div>
      </div>

      <div className="loupe-title__reticle" aria-hidden="true">
        <span className="loupe-title__ring" />
        <span className="loupe-title__dot" />
      </div>
    </div>
  );
}
