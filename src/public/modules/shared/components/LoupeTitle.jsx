import { useEffect, useRef } from "react";

const LOUPE_TARGET_RADIUS = 72;
const COARSE_POINTER_QUERY = "(hover: none), (pointer: coarse)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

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

export function LoupeTitle({ id, lang, className = "", lines }) {
  const stageRef = useRef(null);
  const resolvedLines = normalizeLines(lines);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof window === "undefined") return undefined;
    if (
      window.matchMedia?.(COARSE_POINTER_QUERY)?.matches ||
      window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches
    ) {
      return undefined;
    }

    let stageRect = stage.getBoundingClientRect();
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
    };

    const tick = () => {
      rafId = null;

      smoothX += (pointerX - smoothX) * 0.16;
      smoothY += (pointerY - smoothY) * 0.16;

      const targetPresence = pointerInside ? 1 : 0;
      presence += (targetPresence - presence) * (pointerInside ? 0.12 : 0.085);

      const targetLoupeR = pointerInside ? LOUPE_TARGET_RADIUS : 0;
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
  }, []);

  const mergedClassName = className ? `loupe-title ${className}` : "loupe-title";

  return (
    <h1 ref={stageRef} id={id} lang={lang} className={mergedClassName}>
      <span className="loupe-title__base">{renderLines(resolvedLines)}</span>
      <span className="loupe-title__plane" aria-hidden="true">
        <span className="loupe-title__inner">
          <span className="loupe-title__copy">{renderLines(resolvedLines)}</span>
        </span>
      </span>
      <span className="loupe-title__reticle" aria-hidden="true">
        <span className="loupe-title__ring" />
        <span className="loupe-title__dot" />
      </span>
    </h1>
  );
}
