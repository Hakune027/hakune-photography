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

const FIREWORKS_CONFIG = {
  numberOfParticles: 18,
  orbitRadius: { min: 48, max: 88 },
  particleRadius: { min: 8, max: 16 },
  diffuseRadius: { min: 46, max: 92 },
  particleDuration: { min: 850, max: 1380 },
  circleDuration: { min: 1050, max: 1550 },
  circleAlphaDuration: { min: 580, max: 780 },
};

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

function createBurst(x, y, themeMode, now) {
  const palette = themeMode === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  const particleDuration = randomInt(
    FIREWORKS_CONFIG.particleDuration.min,
    FIREWORKS_CONFIG.particleDuration.max,
  );
  const particles = Array.from({ length: FIREWORKS_CONFIG.numberOfParticles }, () => {
    const directionAngle = (randomRange(0, 360) * Math.PI) / 180;
    const distance = randomRange(
      FIREWORKS_CONFIG.diffuseRadius.min,
      FIREWORKS_CONFIG.diffuseRadius.max,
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
        FIREWORKS_CONFIG.particleRadius.min,
        FIREWORKS_CONFIG.particleRadius.max,
      ),
      rotation: (randomRange(0, 360) * Math.PI) / 180,
      spin: randomRange(-0.4, 0.4),
      color: `rgba(${rgb}, ${alpha})`,
      isOutline,
    };
  });

  const circleDuration = randomInt(
    FIREWORKS_CONFIG.circleDuration.min,
    FIREWORKS_CONFIG.circleDuration.max,
  );
  const circleAlphaDuration = randomInt(
    FIREWORKS_CONFIG.circleAlphaDuration.min,
    FIREWORKS_CONFIG.circleAlphaDuration.max,
  );
  const circle = {
    x,
    y,
    color: palette.circle,
    startRadius: 1,
    endRadius: randomInt(FIREWORKS_CONFIG.orbitRadius.min, FIREWORKS_CONFIG.orbitRadius.max),
    startLineWidth: 2.8,
    startAlpha: palette.circleAlpha,
    duration: circleDuration,
    alphaDuration: circleAlphaDuration,
  };

  return {
    startTime: now,
    particleDuration,
    particles,
    circle,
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
    let width = 0;
    let height = 0;
    let frameId = null;
    const bursts = [];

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
              ctx.lineWidth = 1.25;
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

    const handlePointerDown = (event) => {
      if (reducedMotionQuery?.matches) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (typeof event.clientX !== "number" || typeof event.clientY !== "number") return;

      bursts.push(createBurst(event.clientX, event.clientY, themeModeRef.current, performance.now()));
      if (frameId === null) {
        frameId = window.requestAnimationFrame(renderFrame);
      }
    };

    const handleReducedMotionChange = (event) => {
      if (!event.matches) return;
      bursts.length = 0;
      stopLoop();
    };

    setCanvasSize();
    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    window.addEventListener("resize", setCanvasSize, { passive: true });
    reducedMotionQuery?.addEventListener?.("change", handleReducedMotionChange);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("resize", setCanvasSize);
      reducedMotionQuery?.removeEventListener?.("change", handleReducedMotionChange);
      bursts.length = 0;
      stopLoop();
    };
  }, []);

  return <canvas ref={canvasRef} className="click-fireworks" aria-hidden="true" />;
}
