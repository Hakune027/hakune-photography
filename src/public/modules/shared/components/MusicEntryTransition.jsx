import { useEffect, useRef } from "react";

const TAU = Math.PI * 2;
function ease(value) {
  const t = Math.max(0, Math.min(1, value));
  return t < 0.5 ? 8 * t ** 4 : 1 - ((-2 * t + 2) ** 4) / 2;
}

function strokeDisc(ctx, cx, cy, radius, progress, accent) {
  if (progress <= 0) return;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + TAU * progress);
  ctx.stroke();
}

export function MusicEntryTransition({ transition, paper = "#f6f5f0", accent = "#b83b32", onCover, onComplete }) {
  const canvasRef = useRef(null);
  const callbacksRef = useRef({ onCover, onComplete });
  const colorsRef = useRef({ paper, accent });
  callbacksRef.current = { onCover, onComplete };
  colorsRef.current = { paper, accent };

  useEffect(() => {
    if (!transition) return undefined;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) {
      callbacksRef.current.onCover?.();
      callbacksRef.current.onComplete?.();
      return undefined;
    }

    const outlineDuration = 500;
    const coverDuration = 380;
    const revealDelay = 32;
    const revealDuration = revealDelay + 690;
    const coverAt = outlineDuration + coverDuration;
    const startedAt = performance.now();
    let frame = 0;
    let covered = false;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let cx = 0;
    let cy = 0;
    let radius = 0;
    let farthestCorner = 0;

    const updateGeometry = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const host = document.querySelector(".music-box-host");
      const wasHidden = Boolean(host?.hidden);
      const previousVisibility = host?.style.visibility || "";
      if (wasHidden) {
        host.hidden = false;
        host.style.visibility = "hidden";
      }

      try {
        const record = host?.shadowRoot?.querySelector("#rec");
        const rect = record?.getBoundingClientRect();
        if (rect?.width) {
          cx = rect.left + rect.width / 2;
          cy = rect.top + rect.height / 2;
          // Match the vinyl's outer edge (r=286 in the 600×600 SVG), not the
          // larger platter mat (r=305).
          // `getBoundingClientRect()` includes the SVG's rotation transform, so
          // its width grows and shrinks as the record spins. `offsetWidth` is
          // the untransformed layout size and keeps the transition ring steady.
          radius = record.offsetWidth * (286 / 600);
        }
      } catch { /* Use the component's responsive dimensions as a fallback. */ }

      if (!radius) {
        const mobile = width <= 820;
        const diameter = mobile
          ? Math.max(220, Math.min(width * 0.62, 324))
          : Math.max(260, Math.min(width * 0.365, height - 148, 520));
        cx = mobile ? width / 2 : width * 0.25 - Math.min(10, width * 0.008);
        cy = mobile ? 102 + diameter / 2 : height / 2 + Math.min(18, height * 0.02);
        radius = diameter * (305 / 600);
      }

      if (wasHidden) {
        host.hidden = true;
        host.style.visibility = previousVisibility;
      }

      farthestCorner = Math.max(
        Math.hypot(cx, cy),
        Math.hypot(width - cx, cy),
        Math.hypot(cx, height - cy),
        Math.hypot(width - cx, height - cy),
      );
    };
    const resize = () => updateGeometry();

    const paint = (now) => {
      // The music box is fetched and mounted asynchronously. Re-read its real
      // disc bounds during the transition so an early fallback measurement
      // cannot leave the outline at the wrong size for the whole animation.
      updateGeometry();
      const elapsed = now - startedAt;
      ctx.clearRect(0, 0, width, height);

      if (elapsed < outlineDuration) {
        strokeDisc(ctx, cx, cy, radius, ease(elapsed / outlineDuration), colorsRef.current.accent);
      } else if (elapsed < coverAt) {
        const progress = ease((elapsed - outlineDuration) / coverDuration);
        const expansion = (farthestCorner + radius + 6) * progress;
        const innerRadius = Math.max(0, radius - expansion);
        const outerRadius = radius + expansion;

        // Expand a paper annulus inward and outward from the traced vinyl edge.
        ctx.fillStyle = colorsRef.current.paper;
        ctx.beginPath();
        ctx.arc(cx, cy, outerRadius, 0, TAU);
        ctx.fill();
        if (innerRadius > 0) {
          ctx.globalCompositeOperation = "destination-out";
          ctx.beginPath();
          ctx.arc(cx, cy, innerRadius, 0, TAU);
          ctx.fill();
          ctx.globalCompositeOperation = "source-over";
        }
        ctx.strokeStyle = colorsRef.current.accent;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        if (!covered) {
          covered = true;
          callbacksRef.current.onCover?.();
        }
        const revealElapsed = elapsed - coverAt;
        const pageProgress = ease((revealElapsed - revealDelay) / 690);
        ctx.globalAlpha = 1 - pageProgress;
        ctx.fillStyle = colorsRef.current.paper;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 1;

        // Hold the traced ring over the fading paper until the turntable has appeared.
        const ringFade = 1 - pageProgress;
        ctx.globalAlpha = ringFade;
        strokeDisc(ctx, cx, cy, radius, 1, colorsRef.current.accent);
        ctx.globalAlpha = 1;
      }

      if (elapsed >= coverAt + revealDuration) {
        ctx.clearRect(0, 0, width, height);
        callbacksRef.current.onComplete?.();
        return;
      }
      frame = window.requestAnimationFrame(paint);
    };

    resize();
    window.addEventListener("resize", resize);
    frame = window.requestAnimationFrame(paint);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [transition]);

  if (!transition) return null;
  return <canvas ref={canvasRef} className="music-entry-transition" aria-hidden="true" />;
}
