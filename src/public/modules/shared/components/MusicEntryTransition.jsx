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

const GLASS_BOKEH = [
  [0.14, 0.34, 0.19, "rgba(116, 168, 206, 0.13)"],
  [0.82, 0.28, 0.22, "rgba(218, 178, 130, 0.10)"],
  [0.36, 0.72, 0.16, "rgba(218, 182, 138, 0.08)"],
  [0.72, 0.76, 0.24, "rgba(104, 152, 192, 0.11)"],
];

function drawGlassBackdrop(ctx, width, height) {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#0b111a");
  sky.addColorStop(0.48, "#121d2a");
  sky.addColorStop(0.68, "#162332");
  sky.addColorStop(1, "#0c141f");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const unit = Math.max(width, height);
  for (const [nx, ny, nr, color] of GLASS_BOKEH) {
    const gx = width * nx;
    const gy = height * ny;
    const gr = unit * nr;
    const orb = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    orb.addColorStop(0, color);
    orb.addColorStop(1, "rgba(18, 29, 42, 0)");
    ctx.fillStyle = orb;
    ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }

  ctx.save();
  ctx.strokeStyle = "rgba(176, 199, 220, 0.08)";
  ctx.lineWidth = 1;
  for (const ratio of [0.17, 0.46, 0.81]) {
    const x = Math.round(width * ratio) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  ctx.restore();
}

export function MusicEntryTransition({ transition, glassTheme = false, paper = "#f6f5f0", accent = "#b83b32", onStart, onCover, onComplete }) {
  const canvasRef = useRef(null);
  const callbacksRef = useRef({ onStart, onCover, onComplete });
  const colorsRef = useRef({ glassTheme, paper, accent });
  callbacksRef.current = { onStart, onCover, onComplete };
  colorsRef.current = { glassTheme, paper, accent };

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
    const maxWaitForRecordMs = 600;
    const waitStartedAt = performance.now();
    let startedAt = null;
    let startedNotified = false;
    let geometryReady = false;
    let frame = 0;
    let covered = false;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let cx = 0;
    let cy = 0;
    let radius = 0;
    let farthestCorner = 0;
    let backdropCanvas = null;
    let backdropWidth = 0;
    let backdropHeight = 0;

    const blitGlassBackdrop = () => {
      const pixelWidth = canvas.width;
      const pixelHeight = canvas.height;
      if (!backdropCanvas) backdropCanvas = document.createElement("canvas");
      if (backdropWidth !== pixelWidth || backdropHeight !== pixelHeight) {
        backdropCanvas.width = pixelWidth;
        backdropCanvas.height = pixelHeight;
        backdropWidth = pixelWidth;
        backdropHeight = pixelHeight;
        const backdropCtx = backdropCanvas.getContext("2d");
        if (backdropCtx) {
          backdropCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawGlassBackdrop(backdropCtx, width, height);
        }
      }
      ctx.drawImage(backdropCanvas, 0, 0, width, height);
    };

    const updateFarthestCorner = () => {
      const spanWidth = Math.max(width, window.innerWidth);
      const spanHeight = Math.max(height, window.innerHeight);
      farthestCorner = Math.max(
        Math.hypot(cx, cy),
        Math.hypot(spanWidth - cx, cy),
        Math.hypot(cx, spanHeight - cy),
        Math.hypot(spanWidth - cx, spanHeight - cy),
      );
    };

    const syncCanvasSize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      width = rect.width || window.innerWidth;
      height = rect.height || window.innerHeight;
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (radius > 0) updateFarthestCorner();
    };

    const measureRecord = () => {
      const host = document.querySelector(".music-box-host");
      const record = host?.shadowRoot?.querySelector("#rec");
      if (!host || !record) return false;

      const wasHidden = Boolean(host.hidden);
      const previousVisibility = host.style.visibility;
      const previousRight = host.style.right;
      const previousWidth = host.style.width;
      const previousHeight = host.style.height;
      if (wasHidden) {
        // Measure at the full viewport dimensions the Music Box will occupy
        // once the previous scrollable page unmounts at onCover.
        host.hidden = false;
        host.style.visibility = "hidden";
        host.style.right = "auto";
        host.style.width = `${window.innerWidth}px`;
        host.style.height = `${window.innerHeight}px`;
      }

      let measured = false;
      try {
        const matrix = record.getScreenCTM();
        if (matrix) {
          const nextRadius = 286 * Math.hypot(matrix.a, matrix.b);
          if (Number.isFinite(nextRadius) && nextRadius > 0) {
            // Use SVG user-space coordinates so parent scaling, the music-box
            // layout, and the disc's own rotation all match the visible record.
            cx = matrix.a * 300 + matrix.c * 300 + matrix.e;
            cy = matrix.b * 300 + matrix.d * 300 + matrix.f;
            radius = nextRadius;
            measured = true;
          }
        }
      } catch { /* Fall back to responsive dimensions if CTM is unavailable. */ } finally {
        if (wasHidden) {
          host.hidden = true;
          host.style.visibility = previousVisibility;
          host.style.right = previousRight;
          host.style.width = previousWidth;
          host.style.height = previousHeight;
        }
      }

      if (measured) updateFarthestCorner();
      return measured;
    };

    const applyFallbackGeometry = () => {
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const mobile = viewportWidth <= 820;
      const shortMobile = mobile && viewportHeight <= 640;
      const diameter = shortMobile
        ? Math.max(160, Math.min(viewportWidth * 0.44, viewportHeight * 0.28, 226))
        : mobile
          ? Math.max(190, Math.min(viewportWidth * 0.52, viewportHeight * 0.30, 270))
          : Math.max(240, Math.min(viewportWidth * 0.345, viewportHeight - 224, 480));
      cx = mobile ? viewportWidth / 2 : viewportWidth * 0.25;
      cy = mobile ? 84 + diameter * (22 / 600 + 0.5) + (shortMobile ? 24 : 34) : viewportHeight / 2;
      radius = diameter * (286 / 600);
      updateFarthestCorner();
    };

    const resize = () => {
      syncCanvasSize();
      if (!measureRecord() && !geometryReady && startedAt !== null) {
        applyFallbackGeometry();
      }
    };

    const paint = (now) => {
      syncCanvasSize();

      if (startedAt === null) {
        // Wait briefly for the asynchronously mounted music-box shadow DOM so
        // the first stroke uses the real disc bounds without stalling the entry.
        if (measureRecord()) {
          geometryReady = true;
          startedAt = now;
        } else if (now - waitStartedAt >= maxWaitForRecordMs) {
          applyFallbackGeometry();
          startedAt = now;
        } else {
          frame = window.requestAnimationFrame(paint);
          return;
        }
        if (!startedNotified) {
          startedNotified = true;
          callbacksRef.current.onStart?.();
        }
      }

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
        if (colorsRef.current.glassTheme) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, outerRadius, 0, TAU);
          if (innerRadius > 0) {
            ctx.moveTo(cx + innerRadius, cy);
            ctx.arc(cx, cy, innerRadius, 0, TAU);
          }
          ctx.clip("evenodd");
          blitGlassBackdrop();
          ctx.restore();
        } else {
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
        if (colorsRef.current.glassTheme) {
          blitGlassBackdrop();
        } else {
          ctx.fillStyle = colorsRef.current.paper;
          ctx.fillRect(0, 0, width, height);
        }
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

    syncCanvasSize();
    window.addEventListener("resize", resize);
    frame = window.requestAnimationFrame(paint);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      ctx.clearRect(0, 0, width, height);
      if (backdropCanvas) {
        backdropCanvas.width = backdropCanvas.height = 0;
        backdropCanvas = null;
      }
    };
  }, [transition]);

  if (!transition) return null;
  return <canvas ref={canvasRef} className="music-entry-transition" aria-hidden="true" />;
}
