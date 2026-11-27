import { useEffect, useRef } from "react";
import { getDeviceEnvironment, subscribeDeviceEnvironment } from "../../../../shared/device-environment.js";
import { easeOutExpo, stepSpringPoint } from "../utils/cursor-trail-math.js";

const LIGHT_TRAIL_PALETTE = {
  accentStyle: "rgb(187, 45, 36)",
  motes: ["rgb(56, 52, 48)", "rgb(126, 118, 110)", "rgb(158, 118, 124)", "rgb(187, 45, 36)"],
  moteWeights: [0.34, 0.3, 0.16, 0.2],
  moteAlphaMin: 0.32,
  moteAlphaMax: 0.58,
};

const DARK_TRAIL_PALETTE = {
  accentStyle: "rgb(214, 88, 78)",
  motes: ["rgb(230, 222, 210)", "rgb(168, 158, 148)", "rgb(196, 154, 162)", "rgb(214, 88, 78)"],
  moteWeights: [0.34, 0.3, 0.16, 0.2],
  moteAlphaMin: 0.34,
  moteAlphaMax: 0.62,
};

const PHOTO_GLINT_PALETTE = {
  motes: ["250, 246, 238", "236, 228, 216", "242, 214, 206"],
  moteWeights: [0.56, 0.28, 0.16],
  alphaMin: 0.2,
  alphaMax: 0.38,
};

const INTERACTIVE_SELECTOR = 'a, button, summary, [role="button"], select, label';
const PHOTO_SURFACE_SELECTOR = "img, picture, .deferred-image-shell, .cover-drafting-frame__media";
const SUPPRESSED_SURFACE_SELECTOR = ".archive-nav, .site-preference-controls, .preference-menu__panel, .ukiyo-ink-bloom, .washi-veil-stage, .loupe-title, .lightbox__image-viewport.is-dragging";

const MAX_MOTES = 48;
const MOTE_SPAWN_DISTANCE_PX = 26;
const SCROLL_JUMP_THRESHOLD_PX = 420;
const SCROLL_HIT_TEST_INTERVAL_MS = 200;
const GLINT_SPRITE_SIZE = 24;
const TWO_PI = Math.PI * 2;

function randomRange(min, max) {
  return min + Math.random() * (max - min);
}

function pickWeightedIndex(weights) {
  let roll = Math.random();
  for (let index = 0; index < weights.length; index += 1) {
    roll -= weights[index] ?? 0;
    if (roll <= 0) return index;
  }
  return 0;
}

function pickMoteKind() {
  const roll = Math.random();
  if (roll < 0.34) return "diamond";
  if (roll < 0.6) return "ring";
  if (roll < 0.82) return "cross";
  return "dot";
}

function createGlintSprites() {
  return PHOTO_GLINT_PALETTE.motes.map((rgb) => {
    const sprite = document.createElement("canvas");
    sprite.width = GLINT_SPRITE_SIZE;
    sprite.height = GLINT_SPRITE_SIZE;
    const spriteCtx = sprite.getContext("2d");
    if (!spriteCtx) return null;
    const half = GLINT_SPRITE_SIZE * 0.5;
    const glow = spriteCtx.createRadialGradient(half, half, 0, half, half, half);
    glow.addColorStop(0, `rgba(${rgb}, 1)`);
    glow.addColorStop(0.42, `rgba(${rgb}, 0.36)`);
    glow.addColorStop(1, `rgba(${rgb}, 0)`);
    spriteCtx.fillStyle = glow;
    spriteCtx.fillRect(0, 0, GLINT_SPRITE_SIZE, GLINT_SPRITE_SIZE);
    return sprite;
  });
}

function createMote(pageX, pageY, vx, vy, palette, now, interactive = false, overPhoto = false) {
  const speed = Math.hypot(vx, vy);
  const travelAngle = speed > 5 ? Math.atan2(vy, vx) : randomRange(0, TWO_PI);
  const side = Math.random() < 0.5 ? 1 : -1;
  const partingAngle = travelAngle + side * randomRange(1.05, 2.05);
  const brushOffset = overPhoto ? randomRange(1.5, 6.5) : randomRange(2, 9);
  const driftDistance = overPhoto
    ? randomRange(8, 20) + Math.min(8, speed * 0.008)
    : randomRange(12, 32) + Math.min(14, speed * 0.012);
  const dragCarry = Math.min(overPhoto ? 6 : 10, speed * 0.008);
  const cosPart = Math.cos(partingAngle);
  const sinPart = Math.sin(partingAngle);

  if (overPhoto) {
    return {
      kind: "glint",
      startPageX: pageX + cosPart * brushOffset + randomRange(-1.5, 1.5),
      startPageY: pageY + sinPart * brushOffset + randomRange(-1.5, 1.5),
      dx: cosPart * driftDistance + Math.cos(travelAngle) * dragCarry,
      dy: sinPart * driftDistance + Math.sin(travelAngle) * dragCarry,
      size: randomRange(2.4, 4.6),
      rotation: 0,
      spin: 0,
      spriteIndex: pickWeightedIndex(PHOTO_GLINT_PALETTE.moteWeights),
      colorStyle: "",
      alpha: randomRange(PHOTO_GLINT_PALETTE.alphaMin, PHOTO_GLINT_PALETTE.alphaMax),
      startTime: now,
      duration: randomRange(560, 860),
    };
  }

  const kind = pickMoteKind();
  const colorStyle = interactive && Math.random() < 0.42
    ? palette.accentStyle
    : palette.motes[pickWeightedIndex(palette.moteWeights)];

  return {
    kind,
    startPageX: pageX + cosPart * brushOffset + randomRange(-2, 2),
    startPageY: pageY + sinPart * brushOffset + randomRange(-2, 2),
    dx: cosPart * driftDistance + Math.cos(travelAngle) * dragCarry,
    dy: sinPart * driftDistance + Math.sin(travelAngle) * dragCarry,
    size: kind === "ring"
      ? randomRange(8.5, 15.5)
      : kind === "diamond"
        ? randomRange(3.6, 6.4)
        : kind === "cross"
          ? randomRange(3.2, 5.2)
          : randomRange(1.5, 2.7),
    rotation: kind === "cross" ? (Math.random() < 0.5 ? 0 : Math.PI / 4) : randomRange(0, Math.PI),
    spin: kind === "ring" ? 0 : side * randomRange(0.25, 0.85),
    spriteIndex: -1,
    colorStyle,
    alpha: randomRange(palette.moteAlphaMin, palette.moteAlphaMax),
    startTime: now,
    duration: kind === "ring" ? randomRange(720, 1020) : randomRange(780, 1180),
  };
}

function renderMotes(ctx, motes, glintSprites, now, scrollX, scrollY, width, height) {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let drewAny = false;

  for (let index = motes.length - 1; index >= 0; index -= 1) {
    const mote = motes[index];
    const elapsed = now - mote.startTime;
    if (elapsed >= mote.duration) {
      motes.splice(index, 1);
      continue;
    }

    const progress = elapsed / mote.duration;
    const eased = easeOutExpo(progress);
    const fadeInRaw = Math.min(1, progress * 5);
    const invFadeIn = 1 - fadeInRaw;
    const fadeIn = 1 - invFadeIn * invFadeIn * invFadeIn;
    const fadeOut = Math.pow(1 - progress, 1.4);
    const alpha = mote.alpha * fadeIn * fadeOut;
    if (alpha <= 0.008) continue;

    const x = mote.startPageX + mote.dx * eased - scrollX;
    const y = mote.startPageY + mote.dy * eased - scrollY;
    if (x < -28 || x > width + 28 || y < -28 || y > height + 28) continue;

    ctx.globalAlpha = alpha;
    let extent = 4;

    if (mote.kind === "glint") {
      const sprite = glintSprites[mote.spriteIndex];
      if (!sprite) continue;
      const r = mote.size * (0.7 + 0.3 * fadeIn) * (1 - progress * 0.35);
      ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
      extent = r + 2;
    } else if (mote.kind === "ring") {
      const radius = 1.8 + mote.size * eased;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TWO_PI);
      ctx.lineWidth = Math.max(0.35, 1.05 * (1 - progress * 0.65));
      ctx.strokeStyle = mote.colorStyle;
      ctx.stroke();
      extent = radius + 2.5;
    } else if (mote.kind === "diamond") {
      const r = mote.size * (0.85 + 0.15 * fadeIn) * (1 - progress * 0.35);
      const angle = mote.rotation + mote.spin * eased;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const ry = r * 1.18;
      const rx = r * 0.86;
      const vx = -sin * ry;
      const vy = cos * ry;
      const hx = cos * rx;
      const hy = sin * rx;
      ctx.beginPath();
      ctx.moveTo(x - vx, y - vy);
      ctx.lineTo(x + hx, y + hy);
      ctx.lineTo(x + vx, y + vy);
      ctx.lineTo(x - hx, y - hy);
      ctx.closePath();
      ctx.lineWidth = 0.95;
      ctx.strokeStyle = mote.colorStyle;
      ctx.stroke();
      extent = ry + 2.5;
    } else if (mote.kind === "cross") {
      const arm = mote.size * (0.85 + 0.15 * fadeIn) * (1 - progress * 0.28);
      const angle = mote.rotation + mote.spin * eased;
      const cos = Math.cos(angle) * arm;
      const sin = Math.sin(angle) * arm;
      ctx.beginPath();
      ctx.moveTo(x - cos, y - sin);
      ctx.lineTo(x + cos, y + sin);
      ctx.moveTo(x + sin, y - cos);
      ctx.lineTo(x - sin, y + cos);
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = mote.colorStyle;
      ctx.stroke();
      extent = arm + 2.5;
    } else {
      const r = Math.max(0.3, mote.size * (1 - progress * 0.62));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TWO_PI);
      ctx.fillStyle = mote.colorStyle;
      ctx.fill();
      extent = r + 2;
    }

    drewAny = true;
    if (x - extent < minX) minX = x - extent;
    if (y - extent < minY) minY = y - extent;
    if (x + extent > maxX) maxX = x + extent;
    if (y + extent > maxY) maxY = y + extent;
  }

  ctx.globalAlpha = 1;
  if (!drewAny) return null;

  const left = Math.max(0, Math.floor(minX - 2));
  const top = Math.max(0, Math.floor(minY - 2));
  const right = Math.min(width, Math.ceil(maxX + 2));
  const bottom = Math.min(height, Math.ceil(maxY + 2));
  return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
}

export function CursorTrail({ themeMode = "light" }) {
  const canvasRef = useRef(null);
  const themeModeRef = useRef(themeMode);

  useEffect(() => {
    themeModeRef.current = themeMode;
  }, [themeMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return undefined;

    const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let deviceEnv = getDeviceEnvironment();
    const glintSprites = createGlintSprites();

    let width = 0;
    let height = 0;
    let frameId = null;
    let lastFrameTime = 0;
    let lastMoveTime = 0;
    let lastScrollHitTestTime = 0;
    let scrollDirty = false;
    let pointerActive = false;
    let pointerInside = false;
    let pointerSuppressed = false;
    let clientX = 0;
    let clientY = 0;
    let lastScrollX = window.scrollX;
    let lastScrollY = window.scrollY;
    let targetPageX = 0;
    let targetPageY = 0;
    let targetInteractive = false;
    let targetOverPhoto = false;
    let moteDistanceAccumulator = 0;
    let lastDirtyRect = null;

    let emitterState = { x: 0, y: 0, vx: 0, vy: 0, speed: 0 };
    const motes = [];

    const currentPalette = () => (
      themeModeRef.current === "dark" ? DARK_TRAIL_PALETTE : LIGHT_TRAIL_PALETTE
    );

    const setCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lastDirtyRect = null;
    };

    const stopAndClear = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      scrollDirty = false;
      pointerActive = false;
      pointerInside = false;
      pointerSuppressed = false;
      motes.length = 0;
      lastDirtyRect = null;
      ctx.clearRect(0, 0, width, height);
    };

    const renderFrame = (now) => {
      const dt = lastFrameTime > 0 ? Math.min(0.04, Math.max(0.001, (now - lastFrameTime) / 1000)) : 0.016;
      lastFrameTime = now;

      const scrollX = window.scrollX;
      const scrollY = window.scrollY;

      if (scrollDirty) {
        scrollDirty = false;
        const scrollJump = Math.hypot(scrollX - lastScrollX, scrollY - lastScrollY);
        lastScrollX = scrollX;
        lastScrollY = scrollY;

        if (
          pointerInside
          && !reducedMotionQuery?.matches
          && deviceEnv.hoverCapable
          && !document.documentElement.classList.contains("lightbox-open")
        ) {
          targetPageX = clientX + scrollX;
          targetPageY = clientY + scrollY;

          if (scrollJump > SCROLL_JUMP_THRESHOLD_PX) {
            emitterState = { x: targetPageX, y: targetPageY, vx: 0, vy: 0, speed: 0 };
            moteDistanceAccumulator = 0;
          } else if (scrollJump >= 0.5) {
            if (now - lastScrollHitTestTime >= SCROLL_HIT_TEST_INTERVAL_MS) {
              lastScrollHitTestTime = now;
              const hoveredElement = document.elementFromPoint?.(clientX, clientY);
              if (hoveredElement?.closest?.(SUPPRESSED_SURFACE_SELECTOR)) {
                pointerSuppressed = true;
                pointerActive = false;
              } else {
                pointerSuppressed = false;
                targetInteractive = Boolean(hoveredElement?.closest?.(INTERACTIVE_SELECTOR));
                targetOverPhoto = Boolean(hoveredElement?.closest?.(PHOTO_SURFACE_SELECTOR));
              }
            }

            if (!pointerSuppressed) {
              lastMoveTime = now;
              pointerActive = true;
            }
          }
        }
      }

      if (lastDirtyRect) {
        ctx.clearRect(lastDirtyRect.x, lastDirtyRect.y, lastDirtyRect.w, lastDirtyRect.h);
        lastDirtyRect = null;
      }

      if (pointerActive && !pointerSuppressed) {
        const prevX = emitterState.x;
        const prevY = emitterState.y;
        emitterState = stepSpringPoint(emitterState, targetPageX, targetPageY, dt, 44, 0.9);
        const stepDist = Math.hypot(emitterState.x - prevX, emitterState.y - prevY);
        const palette = currentPalette();

        moteDistanceAccumulator += stepDist;
        const baseStep = targetOverPhoto ? MOTE_SPAWN_DISTANCE_PX + 10 : MOTE_SPAWN_DISTANCE_PX;
        const spawnStep = baseStep + Math.min(36, emitterState.speed * 0.015);
        if (moteDistanceAccumulator >= spawnStep) {
          const spawnCount = Math.min(2, Math.floor(moteDistanceAccumulator / spawnStep));
          moteDistanceAccumulator %= spawnStep;
          for (let index = 0; index < spawnCount; index += 1) {
            if (motes.length >= MAX_MOTES) break;
            const t = (index + 1) / spawnCount;
            const spawnPageX = prevX + (emitterState.x - prevX) * t;
            const spawnPageY = prevY + (emitterState.y - prevY) * t;
            motes.push(
              createMote(
                spawnPageX,
                spawnPageY,
                emitterState.vx,
                emitterState.vy,
                palette,
                now,
                targetInteractive,
                targetOverPhoto,
              ),
            );
          }
        }

        if (
          now - lastMoveTime > 95
          && Math.hypot(targetPageX - emitterState.x, targetPageY - emitterState.y) < 0.35
        ) {
          pointerActive = false;
        }
      }

      if (motes.length > 0) {
        lastDirtyRect = renderMotes(ctx, motes, glintSprites, now, scrollX, scrollY, width, height);
      }

      if (pointerActive || motes.length > 0 || scrollDirty) {
        frameId = window.requestAnimationFrame(renderFrame);
      } else {
        frameId = null;
        lastFrameTime = 0;
      }
    };

    const ensureLoop = () => {
      if (frameId === null) {
        lastFrameTime = 0;
        frameId = window.requestAnimationFrame(renderFrame);
      }
    };

    const handlePointerMove = (event) => {
      if (reducedMotionQuery?.matches || !deviceEnv.hoverCapable) return;
      if (event.pointerType && event.pointerType !== "mouse") return;
      if (typeof event.clientX !== "number" || typeof event.clientY !== "number") return;

      const targetElement = event.target instanceof Element ? event.target : null;
      const suppressed =
        event.buttons !== 0
        || document.documentElement.classList.contains("lightbox-open")
        || Boolean(targetElement?.closest?.(SUPPRESSED_SURFACE_SELECTOR));

      clientX = event.clientX;
      clientY = event.clientY;
      lastScrollX = window.scrollX;
      lastScrollY = window.scrollY;
      targetPageX = clientX + lastScrollX;
      targetPageY = clientY + lastScrollY;

      if (suppressed) {
        pointerSuppressed = true;
        pointerActive = false;
        return;
      }

      const now = performance.now();
      const shouldSnap = !pointerInside || pointerSuppressed;

      targetInteractive = Boolean(targetElement?.closest?.(INTERACTIVE_SELECTOR));
      targetOverPhoto = Boolean(targetElement?.closest?.(PHOTO_SURFACE_SELECTOR));
      lastScrollHitTestTime = now;
      lastMoveTime = now;
      pointerInside = true;
      pointerSuppressed = false;
      pointerActive = true;

      if (shouldSnap) {
        emitterState = { x: targetPageX, y: targetPageY, vx: 0, vy: 0, speed: 0 };
        moteDistanceAccumulator = 0;
      }

      ensureLoop();
    };

    const handleScroll = () => {
      if (!pointerInside && motes.length === 0) return;
      scrollDirty = true;
      ensureLoop();
    };

    const handlePointerLeave = () => {
      pointerActive = false;
      pointerInside = false;
      pointerSuppressed = false;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) stopAndClear();
    };

    const handleMotionOrPointerChange = () => {
      if (reducedMotionQuery?.matches || !deviceEnv.hoverCapable) {
        stopAndClear();
      }
    };

    const unsubscribeDeviceEnv = subscribeDeviceEnvironment((nextEnv) => {
      deviceEnv = nextEnv;
      if (!nextEnv.hoverCapable) {
        stopAndClear();
      }
    });

    setCanvasSize();
    document.addEventListener("pointermove", handlePointerMove, { passive: true, capture: true });
    document.addEventListener("pointerleave", handlePointerLeave, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("blur", handlePointerLeave);
    window.addEventListener("resize", setCanvasSize, { passive: true });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    reducedMotionQuery?.addEventListener?.("change", handleMotionOrPointerChange);

    return () => {
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("blur", handlePointerLeave);
      window.removeEventListener("resize", setCanvasSize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      reducedMotionQuery?.removeEventListener?.("change", handleMotionOrPointerChange);
      unsubscribeDeviceEnv();
      stopAndClear();
    };
  }, []);

  return <canvas ref={canvasRef} className="cursor-trail" aria-hidden="true" />;
}
