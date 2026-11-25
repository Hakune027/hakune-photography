import { useEffect, useRef } from "react";

const LIGHT_PALETTE = {
  particles: ["74, 68, 64", "138, 128, 118", "162, 126, 134", "187, 72, 62"],
  weights: [0.34, 0.34, 0.18, 0.14],
  circle: "rgb(142, 132, 124)",
  alphaMin: 0.22,
  alphaMax: 0.56,
  circleAlpha: 0.36,
};

const DARK_PALETTE = {
  particles: ["230, 222, 210", "168, 158, 148", "196, 158, 166", "210, 96, 86"],
  weights: [0.34, 0.34, 0.18, 0.14],
  circle: "rgb(186, 176, 166)",
  alphaMin: 0.24,
  alphaMax: 0.6,
  circleAlpha: 0.38,
};

const DESKTOP_FIREWORKS_CONFIG = {
  numberOfParticles: 18,
  orbitRadius: { min: 48, max: 88 },
  particleRadius: { min: 8, max: 16 },
  diffuseRadius: { min: 46, max: 92 },
  particleDuration: { min: 850, max: 1380 },
  circleDuration: { min: 1050, max: 1550 },
  circleAlphaDuration: { min: 580, max: 780 },
  circleLineWidth: 2.8,
  outlineLineWidth: 1.25,
};

const MOBILE_FIREWORKS_CONFIG = {
  numberOfParticles: 14,
  orbitRadius: { min: 26, max: 48 },
  particleRadius: { min: 4.5, max: 8.5 },
  diffuseRadius: { min: 24, max: 50 },
  particleDuration: { min: 760, max: 1200 },
  circleDuration: { min: 920, max: 1360 },
  circleAlphaDuration: { min: 500, max: 680 },
  circleLineWidth: 2,
  outlineLineWidth: 1,
};

const MOBILE_MEDIA_QUERY = "(max-width: 768px), (hover: none) and (pointer: coarse)";
const TOUCH_TAP_MAX_DISTANCE = 10;
const TOUCH_TAP_MAX_DURATION_MS = 450;

const TRIANGLE_SIN = Math.sin(Math.PI / 3);
const TRIANGLE_COS = Math.cos(Math.PI / 3);

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomRange(min, max) {
  return Math.random() * (max - min) + min;
}

function easeOutExpo(progress) {
  if (progress <= 0) return 0;
  if (progress >= 1) return 1;
  return 1 - Math.pow(2, -10 * progress);
}

function pickWeightedColor(palette) {
  let roll = Math.random();
  for (let index = 0; index < palette.particles.length; index += 1) {
    roll -= palette.weights[index] ?? 0;
    if (roll <= 0) return palette.particles[index];
  }
  return palette.particles[0];
}

function createBurst(x, y, themeMode, now, isCompact = false) {
  const palette = themeMode === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  const config = isCompact ? MOBILE_FIREWORKS_CONFIG : DESKTOP_FIREWORKS_CONFIG;
  const particleDuration = randomInt(
    config.particleDuration.min,
    config.particleDuration.max,
  );
  const particles = Array.from({ length: config.numberOfParticles }, () => {
    const directionAngle = (randomRange(0, 360) * Math.PI) / 180;
    const distance = randomRange(
      config.diffuseRadius.min,
      config.diffuseRadius.max,
    );
    const rgb = pickWeightedColor(palette);
    const alpha = randomRange(palette.alphaMin, palette.alphaMax);
    const isOutline = Math.random() < 0.22;

    return {
      startX: x,
      startY: y,
      endX: x + distance * Math.cos(directionAngle),
      endY: y + distance * Math.sin(directionAngle),
      startRadius: randomRange(
        config.particleRadius.min,
        config.particleRadius.max,
      ),
      rotation: (randomRange(0, 360) * Math.PI) / 180,
      spin: randomRange(-0.4, 0.4),
      color: `rgba(${rgb}, ${alpha})`,
      isOutline,
    };
  });

  const circleDuration = randomInt(
    config.circleDuration.min,
    config.circleDuration.max,
  );
  const circleAlphaDuration = randomInt(
    config.circleAlphaDuration.min,
    config.circleAlphaDuration.max,
  );
  const circle = {
    x,
    y,
    color: palette.circle,
    startRadius: 1,
    endRadius: randomInt(config.orbitRadius.min, config.orbitRadius.max),
    startLineWidth: config.circleLineWidth,
    startAlpha: palette.circleAlpha,
    duration: circleDuration,
    alphaDuration: circleAlphaDuration,
  };

  return {
    startTime: now,
    particleDuration,
    particles,
    circle,
    outlineLineWidth: config.outlineLineWidth,
    totalDuration: Math.max(particleDuration, circleDuration, circleAlphaDuration),
  };
}

export function ClickFireworks({ themeMode = "light" }) {
  const canvasRef = useRef(null);
  const themeModeRef = useRef(themeMode);

  useEffect(() => {
    themeModeRef.current = themeMode;
  }, [themeMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const mobileQuery = window.matchMedia?.(MOBILE_MEDIA_QUERY);
    let width = 0;
    let height = 0;
    let frameId = null;
    const bursts = [];
    const activeTouchIds = new Set();
    let touchCandidate = null;

    const clearTouchTracking = () => {
      activeTouchIds.clear();
      touchCandidate = null;
    };

    const isCompactViewport = () => Boolean(mobileQuery?.matches || width <= 768);

    const setCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const stopLoop = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      ctx.clearRect(0, 0, width, height);
    };

    const renderFrame = (now) => {
      ctx.clearRect(0, 0, width, height);

      for (let index = bursts.length - 1; index >= 0; index -= 1) {
        const burst = bursts[index];
        const elapsed = now - burst.startTime;
        if (elapsed >= burst.totalDuration) {
          bursts.splice(index, 1);
          continue;
        }

        if (elapsed < burst.particleDuration) {
          const eased = easeOutExpo(elapsed / burst.particleDuration);
          for (const particle of burst.particles) {
            const radius = particle.startRadius * (1 - eased);
            if (radius <= 0.15) continue;
            const currentX = particle.startX + (particle.endX - particle.startX) * eased;
            const currentY = particle.startY + (particle.endY - particle.startY) * eased;
            ctx.save();
            ctx.translate(currentX, currentY);
            ctx.rotate(particle.rotation + particle.spin * eased);
            ctx.beginPath();
            ctx.moveTo(0, -radius);
            ctx.lineTo(radius * TRIANGLE_SIN, radius * TRIANGLE_COS);
            ctx.lineTo(-radius * TRIANGLE_SIN, radius * TRIANGLE_COS);
            ctx.closePath();
            if (particle.isOutline) {
              ctx.strokeStyle = particle.color;
              ctx.lineWidth = burst.outlineLineWidth;
              ctx.stroke();
            } else {
              ctx.fillStyle = particle.color;
              ctx.fill();
            }
            ctx.restore();
          }
        }

        const { circle } = burst;
        if (elapsed < circle.duration && elapsed < circle.alphaDuration) {
          const eased = easeOutExpo(elapsed / circle.duration);
          const alphaProgress = Math.min(1, elapsed / circle.alphaDuration);
          const radius = circle.startRadius + (circle.endRadius - circle.startRadius) * eased;
          const lineWidth = circle.startLineWidth * (1 - eased);
          const alpha = circle.startAlpha * (1 - alphaProgress);
          if (alpha > 0.002 && lineWidth > 0.05) {
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(circle.x, circle.y, radius, 0, Math.PI * 2, true);
            ctx.lineWidth = lineWidth;
            ctx.strokeStyle = circle.color;
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      if (bursts.length > 0) {
        frameId = window.requestAnimationFrame(renderFrame);
      } else {
        frameId = null;
      }
    };

    const spawnBurst = (x, y) => {
      if (reducedMotionQuery?.matches) return;
      bursts.push(
        createBurst(x, y, themeModeRef.current, performance.now(), isCompactViewport()),
      );
      if (frameId === null) {
        frameId = window.requestAnimationFrame(renderFrame);
      }
    };

    const handlePointerDown = (event) => {
      if (reducedMotionQuery?.matches) return;
      if (typeof event.clientX !== "number" || typeof event.clientY !== "number") return;

      if (event.pointerType === "mouse") {
        if (event.button !== 0) return;
        spawnBurst(event.clientX, event.clientY);
        return;
      }

      const hasOtherTouches = activeTouchIds.size > 0;
      activeTouchIds.add(event.pointerId);
      if (hasOtherTouches || event.isPrimary === false) {
        touchCandidate = null;
        return;
      }

      touchCandidate = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startTime: performance.now(),
        scrollX: window.scrollX,
        scrollY: window.scrollY,
      };
    };

    const handlePointerMove = (event) => {
      if (!touchCandidate || event.pointerId !== touchCandidate.pointerId) return;
      const distance = Math.hypot(
        event.clientX - touchCandidate.startX,
        event.clientY - touchCandidate.startY,
      );
      if (distance > TOUCH_TAP_MAX_DISTANCE) {
        touchCandidate = null;
      }
    };

    const handlePointerUp = (event) => {
      if (event.pointerType === "mouse") return;
      activeTouchIds.delete(event.pointerId);

      const candidate = touchCandidate;
      if (!candidate || candidate.pointerId !== event.pointerId) return;
      touchCandidate = null;

      if (typeof event.clientX !== "number" || typeof event.clientY !== "number") return;
      const distance = Math.hypot(
        event.clientX - candidate.startX,
        event.clientY - candidate.startY,
      );
      const elapsed = performance.now() - candidate.startTime;
      const scrolled =
        window.scrollX !== candidate.scrollX || window.scrollY !== candidate.scrollY;

      if (distance <= TOUCH_TAP_MAX_DISTANCE && elapsed <= TOUCH_TAP_MAX_DURATION_MS && !scrolled) {
        spawnBurst(event.clientX, event.clientY);
      }
    };

    const handlePointerCancel = (event) => {
      if (event.pointerType === "mouse") return;
      activeTouchIds.delete(event.pointerId);
      if (touchCandidate?.pointerId === event.pointerId) {
        touchCandidate = null;
      }
    };

    const handleScroll = () => {
      if (touchCandidate) {
        touchCandidate = null;
      }
    };

    const handleReducedMotionChange = (event) => {
      if (!event.matches) return;
      clearTouchTracking();
      bursts.length = 0;
      stopLoop();
    };

    setCanvasSize();
    document.addEventListener("pointerdown", handlePointerDown, { passive: true, capture: true });
    document.addEventListener("pointermove", handlePointerMove, { passive: true, capture: true });
    document.addEventListener("pointerup", handlePointerUp, { passive: true, capture: true });
    document.addEventListener("pointercancel", handlePointerCancel, { passive: true, capture: true });
    document.addEventListener("scroll", handleScroll, { passive: true, capture: true });
    window.addEventListener("blur", clearTouchTracking);
    window.addEventListener("resize", setCanvasSize, { passive: true });
    reducedMotionQuery?.addEventListener?.("change", handleReducedMotionChange);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("pointerup", handlePointerUp, true);
      document.removeEventListener("pointercancel", handlePointerCancel, true);
      document.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("blur", clearTouchTracking);
      window.removeEventListener("resize", setCanvasSize);
      reducedMotionQuery?.removeEventListener?.("change", handleReducedMotionChange);
      clearTouchTracking();
      bursts.length = 0;
      stopLoop();
    };
  }, []);

  return <canvas ref={canvasRef} className="click-fireworks" aria-hidden="true" />;
}
