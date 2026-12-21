import { useEffect, useRef } from "react";
import { getDeviceEnvironment, subscribeDeviceEnvironment } from "../../../../shared/device-environment.js";
import {
  easeOutExpo,
  findRectCrossingSegment,
  resolveRectBoundaryCrossing,
  sampleTrailPath,
} from "../utils/cursor-trail-math.js";
import { createPhotoWaterRippleEngine } from "../utils/photo-water-ripple.js";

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

const PHOTO_OPTICAL_PALETTE = {
  glints: ["255, 252, 246", "244, 236, 224", "246, 214, 206"],
  weights: [0.58, 0.26, 0.16],
  strokeStyles: ["rgb(255, 251, 245)", "rgb(242, 234, 222)", "rgb(242, 198, 188)"],
  glintAlphaMin: 0.38,
  glintAlphaMax: 0.64,
  opticAlphaMin: 0.26,
  opticAlphaMax: 0.46,
};

const INTERACTIVE_SELECTOR = 'a, button, summary, [role="button"], select, label';
const PHOTO_SURFACE_SELECTOR = "img, picture, .deferred-image-shell, .cover-drafting-frame__media";
const PHOTO_CLIP_CONTAINER_SELECTOR = ".deferred-image-shell, .cover-drafting-frame__media, .archive-nav__collection-thumb";
const PHOTO_SCAN_SELECTOR = ".deferred-image-shell > img, .cover-drafting-frame__media img";
const SUPPRESSED_SURFACE_SELECTOR = ".archive-nav, .site-preference-controls, .preference-menu__panel, .ukiyo-ink-bloom, .washi-veil-stage, .loupe-title, .lightbox__image-viewport.is-dragging";

const MAX_MOTES = 50;
const MAX_SPAWNS_PER_FRAME = 4;
const MOTE_SPAWN_DISTANCE_PX = 28;
const MIN_SAMPLE_STEP_PX = 1.5;
const MAX_POINTER_SPEED_PX = 3600;
const SCROLL_JUMP_THRESHOLD_PX = 420;
const SCROLL_HIT_TEST_INTERVAL_MS = 200;
const PHOTO_RECT_CACHE_TTL_MS = 450;
const THRESHOLD_COOLDOWN_MS = 130;
const GLINT_SPRITE_SIZE = 28;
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

function pickPaperMoteKind() {
  const roll = Math.random();
  if (roll < 0.34) return "diamond";
  if (roll < 0.6) return "ring";
  if (roll < 0.82) return "cross";
  return "dot";
}

function pickPhotoMoteKind() {
  return Math.random() < 0.68 ? "glint" : "starlet";
}

function createGlintSprites() {
  return PHOTO_OPTICAL_PALETTE.glints.map((rgb) => {
    const sprite = document.createElement("canvas");
    sprite.width = GLINT_SPRITE_SIZE;
    sprite.height = GLINT_SPRITE_SIZE;
    const spriteCtx = sprite.getContext("2d");
    if (!spriteCtx) return null;
    const half = GLINT_SPRITE_SIZE * 0.5;
    const glow = spriteCtx.createRadialGradient(half, half, 0, half, half, half);
    glow.addColorStop(0, `rgba(${rgb}, 1)`);
    glow.addColorStop(0.22, `rgba(${rgb}, 0.82)`);
    glow.addColorStop(0.48, `rgba(${rgb}, 0.28)`);
    glow.addColorStop(1, `rgba(${rgb}, 0)`);
    spriteCtx.fillStyle = glow;
    spriteCtx.fillRect(0, 0, GLINT_SPRITE_SIZE, GLINT_SPRITE_SIZE);
    return sprite;
  });
}

function getVisiblePhotoRect(element) {
  if (!element?.isConnected) return null;
  const img = element.tagName === "IMG" ? element : element.querySelector?.("img");
  const clipContainer = (img || element).closest?.(PHOTO_CLIP_CONTAINER_SELECTOR) || element;
  const clipRect = clipContainer.getBoundingClientRect();
  if (clipRect.width <= 0 || clipRect.height <= 0) return null;

  let left = clipRect.left;
  let right = clipRect.right;
  let top = clipRect.top;
  let bottom = clipRect.bottom;

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const computed = window.getComputedStyle(img);
    if (computed.objectFit === "contain" || computed.objectFit === "scale-down") {
      const boxWidth = clipRect.width;
      const boxHeight = clipRect.height;
      const containScale = Math.min(boxWidth / img.naturalWidth, boxHeight / img.naturalHeight);
      const scale = computed.objectFit === "scale-down" ? Math.min(1, containScale) : containScale;
      const paintedWidth = img.naturalWidth * scale;
      const paintedHeight = img.naturalHeight * scale;
      const padX = Math.max(0, (boxWidth - paintedWidth) * 0.5);
      const padY = Math.max(0, (boxHeight - paintedHeight) * 0.5);
      left += padX;
      right -= padX;
      top += padY;
      bottom -= padY;
    }
  }

  return { left, right, top, bottom };
}

function pointInsideRect(x, y, rect) {
  return Boolean(rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
}

function distanceInsideRectEdge(x, y, rect) {
  return Math.min(x - rect.left, rect.right - x, y - rect.top, rect.bottom - y);
}

function distanceOutsideRect(x, y, rect) {
  const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
  const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
  return Math.hypot(dx, dy);
}

function snapPointToRectEdge(x, y, rect) {
  const cx = Math.min(rect.right, Math.max(rect.left, x));
  const cy = Math.min(rect.bottom, Math.max(rect.top, y));
  const distLeft = Math.abs(cx - rect.left);
  const distRight = Math.abs(rect.right - cx);
  const distTop = Math.abs(cy - rect.top);
  const distBottom = Math.abs(rect.bottom - cy);
  const minDist = Math.min(distLeft, distRight, distTop, distBottom);
  if (minDist === distLeft) return { x: rect.left, y: cy };
  if (minDist === distRight) return { x: rect.right, y: cy };
  if (minDist === distTop) return { x: cx, y: rect.top };
  return { x: cx, y: rect.bottom };
}

function pointInsideAnyRect(x, y, rects) {
  for (let index = 0; index < rects.length; index += 1) {
    if (pointInsideRect(x, y, rects[index])) return true;
  }
  return false;
}

function collectVisiblePhotoPageRects(scrollX, scrollY, viewportWidth, viewportHeight) {
  const images = document.querySelectorAll(PHOTO_SCAN_SELECTOR);
  const rects = [];
  const margin = 120;
  for (let index = 0; index < images.length; index += 1) {
    const img = images[index];
    if (img.closest?.(".lightbox")) continue;
    const rect = getVisiblePhotoRect(img);
    if (!rect) continue;
    if (
      rect.bottom < -margin
      || rect.top > viewportHeight + margin
      || rect.right < -margin
      || rect.left > viewportWidth + margin
    ) {
      continue;
    }
    rects.push({
      left: rect.left + scrollX,
      right: rect.right + scrollX,
      top: rect.top + scrollY,
      bottom: rect.bottom + scrollY,
    });
  }
  return rects;
}

function resolveHoveredPhotoElement(targetElement, clientX, clientY) {
  const candidate =
    targetElement?.closest?.(PHOTO_SURFACE_SELECTOR)
    || (targetElement?.tagName === "BUTTON" ? targetElement.querySelector?.(":scope > .deferred-image-shell") : null)
    || null;
  if (!candidate) return null;
  const rect = getVisiblePhotoRect(candidate);
  if (!pointInsideRect(clientX, clientY, rect)) return null;
  return candidate.tagName === "IMG" ? candidate : candidate.querySelector?.("img") || candidate;
}

function createThresholdPortal(pageX, pageY, vx, vy, palette, now, enteringPhoto) {
  const speed = Math.hypot(vx, vy);
  const travelAngle = speed > 5 ? Math.atan2(vy, vx) : 0;
  return {
    layer: "portal",
    kind: enteringPhoto ? "portal-in" : "portal-out",
    startPageX: pageX,
    startPageY: pageY,
    dx: 0,
    dy: 0,
    size: enteringPhoto ? 24 : 18,
    rotation: enteringPhoto ? travelAngle : Math.PI / 4,
    spin: enteringPhoto ? 0.35 : -0.45,
    spriteIndex: 0,
    colorStyle: enteringPhoto ? PHOTO_OPTICAL_PALETTE.strokeStyles[0] : palette.motes[0],
    accentStyle: palette.accentStyle,
    alpha: enteringPhoto ? 0.56 : 0.48,
    startTime: now,
    duration: enteringPhoto ? 540 : 480,
  };
}

function createMote(pageX, pageY, vx, vy, palette, now, interactive = false, inPhotoRealm = false, photoDepth = 0) {
  const speed = Math.hypot(vx, vy);
  const travelAngle = speed > 5 ? Math.atan2(vy, vx) : randomRange(0, TWO_PI);
  const side = Math.random() < 0.5 ? 1 : -1;
  const partingAngle = travelAngle + side * randomRange(1.05, 2.05);
  const cosPart = Math.cos(partingAngle);
  const sinPart = Math.sin(partingAngle);

  const isTransitioning = photoDepth > 0.08 && photoDepth < 0.92;
  const brushOffset = randomRange(1.2, 5.2 + (1 - photoDepth) * 1.8);
  const driftDistance =
    (7 + (1 - photoDepth) * 8)
    + randomRange(0, 11 + (1 - photoDepth) * 6)
    + Math.min(10, speed * (0.006 + (1 - photoDepth) * 0.003));
  const dragCarry = Math.min(5 + (1 - photoDepth) * 3, speed * 0.006);

  if (inPhotoRealm) {
    const kind = pickPhotoMoteKind();
    const colorIndex = pickWeightedIndex(PHOTO_OPTICAL_PALETTE.weights);
    return {
      layer: "photo",
      kind,
      startPageX: pageX + cosPart * brushOffset + randomRange(-1.5, 1.5),
      startPageY: pageY + sinPart * brushOffset + randomRange(-1.5, 1.5),
      dx: cosPart * driftDistance + Math.cos(travelAngle) * dragCarry,
      dy: sinPart * driftDistance + Math.sin(travelAngle) * dragCarry,
      size: kind === "glint" ? randomRange(3.2, 6.2) : randomRange(3.4, 5.8),
      rotation: kind === "starlet" ? (Math.random() < 0.5 ? 0 : Math.PI / 4) : 0,
      spin: kind === "starlet" ? side * randomRange(0.2, 0.55) : 0,
      spriteIndex: colorIndex,
      colorStyle: PHOTO_OPTICAL_PALETTE.strokeStyles[colorIndex],
      accentStyle: palette.accentStyle,
      haloMix: isTransitioning ? 1 - photoDepth : 0,
      alpha: kind === "glint"
        ? randomRange(PHOTO_OPTICAL_PALETTE.glintAlphaMin, PHOTO_OPTICAL_PALETTE.glintAlphaMax)
        : randomRange(PHOTO_OPTICAL_PALETTE.opticAlphaMin, PHOTO_OPTICAL_PALETTE.opticAlphaMax),
      startTime: now,
      duration: kind === "glint" ? randomRange(620, 940) : randomRange(680, 980),
    };
  }

  const kind = pickPaperMoteKind();
  const colorStyle = interactive && Math.random() < 0.42
    ? palette.accentStyle
    : palette.motes[pickWeightedIndex(palette.moteWeights)];
  const paperScale = 1 - photoDepth * 0.2;

  return {
    layer: "paper",
    kind,
    startPageX: pageX + cosPart * brushOffset + randomRange(-2, 2),
    startPageY: pageY + sinPart * brushOffset + randomRange(-2, 2),
    dx: cosPart * driftDistance + Math.cos(travelAngle) * dragCarry,
    dy: sinPart * driftDistance + Math.sin(travelAngle) * dragCarry,
    size: (kind === "ring"
      ? randomRange(8.5, 15.5)
      : kind === "diamond"
        ? randomRange(3.6, 6.4)
        : kind === "cross"
          ? randomRange(3.2, 5.2)
          : randomRange(1.5, 2.7)) * paperScale,
    rotation: kind === "cross" ? (Math.random() < 0.5 ? 0 : Math.PI / 4) : randomRange(0, Math.PI),
    spin: kind === "ring" ? 0 : side * randomRange(0.25, 0.85),
    spriteIndex: isTransitioning ? 0 : -1,
    colorStyle,
    accentStyle: palette.accentStyle,
    haloMix: isTransitioning ? photoDepth : 0,
    alpha: randomRange(palette.moteAlphaMin, palette.moteAlphaMax) * (1 - photoDepth * 0.18),
    startTime: now,
    duration: kind === "ring" ? randomRange(720, 1020) : randomRange(780, 1180),
  };
}

function drawSingleMote(ctx, mote, glintSprites, progress, eased, fadeIn, alpha, x, y) {
  ctx.globalAlpha = alpha;

  if (mote.kind === "portal-in") {
    const outerR = 3.5 + mote.size * eased;
    const innerR = 1.5 + mote.size * 0.56 * eased;
    const lineW = Math.max(0.3, 1.05 * (1 - progress * 0.7));

    const coreSprite = glintSprites[0];
    if (coreSprite && progress < 0.7) {
      const coreR = 5.5 * (1 - progress * 0.65);
      ctx.globalAlpha = alpha * 0.75 * (1 - progress / 0.7);
      ctx.drawImage(coreSprite, x - coreR, y - coreR, coreR * 2, coreR * 2);
    }

    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, outerR, 0, TWO_PI);
    ctx.lineWidth = lineW;
    ctx.strokeStyle = mote.colorStyle;
    ctx.stroke();

    ctx.globalAlpha = alpha * 0.78;
    ctx.beginPath();
    ctx.arc(x, y, innerR, mote.rotation + progress * 0.9, mote.rotation + progress * 0.9 + Math.PI * 1.15);
    ctx.lineWidth = Math.max(0.3, lineW * 0.9);
    ctx.strokeStyle = mote.accentStyle;
    ctx.stroke();
    return outerR + 3;
  }

  if (mote.kind === "portal-out") {
    const r = 3.5 + mote.size * eased;
    const angle = mote.rotation + mote.spin * eased;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const vx = -sin * r;
    const vy = cos * r;
    const hx = cos * r;
    const hy = sin * r;

    ctx.beginPath();
    ctx.moveTo(x - vx, y - vy);
    ctx.lineTo(x + hx, y + hy);
    ctx.lineTo(x + vx, y + vy);
    ctx.lineTo(x - hx, y - hy);
    ctx.closePath();
    ctx.lineWidth = Math.max(0.3, 0.95 * (1 - progress * 0.65));
    ctx.strokeStyle = mote.colorStyle;
    ctx.stroke();

    const innerR = r * 0.48;
    ctx.globalAlpha = alpha * 0.72;
    ctx.beginPath();
    ctx.arc(x, y, innerR, 0, TWO_PI);
    ctx.lineWidth = 0.65;
    ctx.strokeStyle = mote.accentStyle;
    ctx.stroke();
    return r + 3;
  }

  if (mote.kind === "glint") {
    const sprite = glintSprites[mote.spriteIndex];
    if (!sprite) return 0;
    const r = mote.size * (0.72 + 0.28 * fadeIn) * (1 - progress * 0.3);
    ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
    return r + 2;
  }

  if (mote.kind === "starlet") {
    const arm = mote.size * (0.75 + 0.25 * fadeIn) * (1 - progress * 0.35);
    const angle = mote.rotation + mote.spin * eased;
    const cos = Math.cos(angle) * arm;
    const sin = Math.sin(angle) * arm;
    const sprite = glintSprites[mote.spriteIndex];
    if (sprite) {
      const glowR = arm * 0.85;
      ctx.globalAlpha = alpha * 0.55;
      ctx.drawImage(sprite, x - glowR, y - glowR, glowR * 2, glowR * 2);
    }
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(x - cos, y - sin);
    ctx.lineTo(x + cos, y + sin);
    ctx.moveTo(x + sin, y - cos);
    ctx.lineTo(x - sin, y + cos);
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = mote.colorStyle;
    ctx.stroke();
    return arm + 2.5;
  }

  if (mote.kind === "ring") {
    const radius = 1.8 + mote.size * eased;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TWO_PI);
    ctx.lineWidth = Math.max(0.35, 1.05 * (1 - progress * 0.65));
    ctx.strokeStyle = mote.colorStyle;
    ctx.stroke();
    return radius + 2.5;
  }

  if (mote.kind === "diamond") {
    const r = mote.size * (0.85 + 0.15 * fadeIn) * (1 - progress * 0.35);
    if (mote.haloMix > 0.1 && glintSprites[0]) {
      const glowR = r * 1.1;
      ctx.globalAlpha = alpha * mote.haloMix * 0.45;
      ctx.drawImage(glintSprites[0], x - glowR, y - glowR, glowR * 2, glowR * 2);
      ctx.globalAlpha = alpha;
    }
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
    return ry + 2.5;
  }

  if (mote.kind === "cross") {
    const arm = mote.size * (0.85 + 0.15 * fadeIn) * (1 - progress * 0.28);
    if (mote.haloMix > 0.1 && glintSprites[0]) {
      const glowR = arm * 1.1;
      ctx.globalAlpha = alpha * mote.haloMix * 0.45;
      ctx.drawImage(glintSprites[0], x - glowR, y - glowR, glowR * 2, glowR * 2);
      ctx.globalAlpha = alpha;
    }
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
    return arm + 2.5;
  }

  const r = Math.max(0.3, mote.size * (1 - progress * 0.62));
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TWO_PI);
  ctx.fillStyle = mote.colorStyle;
  ctx.fill();
  return r + 2;
}

function renderMotes(ctx, motes, glintSprites, photoPageRects, now, scrollX, scrollY, width, height) {
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let drewAny = false;

  const paperBucket = [];
  const photoBucket = [];
  const portalBucket = [];

  for (let index = motes.length - 1; index >= 0; index -= 1) {
    const mote = motes[index];
    const elapsed = now - mote.startTime;
    if (elapsed >= mote.duration) {
      motes.splice(index, 1);
      continue;
    }

    const progress = elapsed / mote.duration;
    const eased = easeOutExpo(progress);
    const fadeInRaw = Math.min(1, elapsed / 75);
    const invFadeIn = 1 - fadeInRaw;
    const fadeIn = 1 - invFadeIn * invFadeIn * invFadeIn;
    const fadeOut = Math.pow(1 - progress, 1.38);
    const alpha = mote.alpha * fadeIn * fadeOut;
    if (alpha <= 0.008) continue;

    const x = mote.startPageX + mote.dx * eased - scrollX;
    const y = mote.startPageY + mote.dy * eased - scrollY;
    if (x < -36 || x > width + 36 || y < -36 || y > height + 36) continue;

    const item = { mote, progress, eased, fadeIn, alpha, x, y };
    if (mote.layer === "photo") photoBucket.push(item);
    else if (mote.layer === "portal") portalBucket.push(item);
    else paperBucket.push(item);
  }

  const trackBounds = (x, y, extent) => {
    if (extent <= 0) return;
    drewAny = true;
    if (x - extent < minX) minX = x - extent;
    if (y - extent < minY) minY = y - extent;
    if (x + extent > maxX) maxX = x + extent;
    if (y + extent > maxY) maxY = y + extent;
  };

  if (paperBucket.length > 0) {
    const hasPhotoMasks = photoPageRects.length > 0;
    if (hasPhotoMasks) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      for (let index = 0; index < photoPageRects.length; index += 1) {
        const rect = photoPageRects[index];
        ctx.rect(rect.left - scrollX, rect.top - scrollY, rect.right - rect.left, rect.bottom - rect.top);
      }
      ctx.clip("evenodd");
    }
    for (let index = 0; index < paperBucket.length; index += 1) {
      const item = paperBucket[index];
      const extent = drawSingleMote(ctx, item.mote, glintSprites, item.progress, item.eased, item.fadeIn, item.alpha, item.x, item.y);
      trackBounds(item.x, item.y, extent);
    }
    if (hasPhotoMasks) ctx.restore();
  }

  if (photoBucket.length > 0 && photoPageRects.length > 0) {
    ctx.save();
    ctx.beginPath();
    for (let index = 0; index < photoPageRects.length; index += 1) {
      const rect = photoPageRects[index];
      ctx.rect(rect.left - scrollX, rect.top - scrollY, rect.right - rect.left, rect.bottom - rect.top);
    }
    ctx.clip();
    for (let index = 0; index < photoBucket.length; index += 1) {
      const item = photoBucket[index];
      const extent = drawSingleMote(ctx, item.mote, glintSprites, item.progress, item.eased, item.fadeIn, item.alpha, item.x, item.y);
      trackBounds(item.x, item.y, extent);
    }
    ctx.restore();
  }

  if (portalBucket.length > 0) {
    for (let index = 0; index < portalBucket.length; index += 1) {
      const item = portalBucket[index];
      const extent = drawSingleMote(ctx, item.mote, glintSprites, item.progress, item.eased, item.fadeIn, item.alpha, item.x, item.y);
      trackBounds(item.x, item.y, extent);
    }
  }

  ctx.globalAlpha = 1;
  if (!drewAny) return null;

  const left = Math.max(0, Math.floor(minX - 2));
  const top = Math.max(0, Math.floor(minY - 2));
  const right = Math.min(width, Math.ceil(maxX + 2));
  const bottom = Math.min(height, Math.ceil(maxY + 2));
  return { x: left, y: top, w: Math.max(0, right - left), h: Math.max(0, bottom - top) };
}

export function CursorTrail({ themeMode = "light", trailEnabled = true }) {
  const canvasRef = useRef(null);
  const themeModeRef = useRef(themeMode);
  const trailEnabledRef = useRef(trailEnabled);
  const onTrailEnabledChangeRef = useRef(null);

  useEffect(() => {
    themeModeRef.current = themeMode;
  }, [themeMode]);

  useEffect(() => {
    trailEnabledRef.current = trailEnabled;
    onTrailEnabledChangeRef.current?.(trailEnabled);
  }, [trailEnabled]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return undefined;

    const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let deviceEnv = getDeviceEnvironment();
    const glintSprites = createGlintSprites();
    const waterRippleEngine = createPhotoWaterRippleEngine();

    let width = 0;
    let height = 0;
    let frameId = null;
    let lastFrameTime = 0;
    let lastMoveTime = 0;
    let lastScrollHitTestTime = 0;
    let lastEnterThreshold = { time: -Infinity, element: null };
    let lastExitThreshold = { time: -Infinity, element: null };
    let lastPhotoRectScanTime = 0;
    let cachedPhotoRects = [];
    let scrollDirty = false;
    let pointerInside = false;
    let pointerSuppressed = false;
    let clientX = 0;
    let clientY = 0;
    let lastScrollX = window.scrollX;
    let lastScrollY = window.scrollY;
    let targetPageX = 0;
    let targetPageY = 0;
    let lastHitTestPageX = 0;
    let lastHitTestPageY = 0;
    let targetInteractive = false;
    let targetOverPhoto = false;
    let activePhotoElement = null;
    let photoDepth = 0;
    let moteDistanceAccumulator = 0;
    let lastDirtyRect = null;

    let trailAnchor = { x: 0, y: 0 };
    let lastVelocityX = 0;
    let lastVelocityY = 0;
    const pendingSamples = [];
    const motes = [];

    const currentPalette = () => (
      themeModeRef.current === "dark" ? DARK_TRAIL_PALETTE : LIGHT_TRAIL_PALETTE
    );

    const pushMote = (mote) => {
      if (motes.length >= MAX_MOTES) {
        const evictIndex = motes.findIndex((item) => item.layer !== "portal");
        if (evictIndex >= 0) {
          motes.splice(evictIndex, 1);
        } else {
          motes.shift();
        }
      }
      motes.push(mote);
    };

    const emitThresholdPortal = (
      prevPageX,
      prevPageY,
      nextPageX,
      nextPageY,
      boundaryElement,
      enteringPhoto,
      now,
      rawPoints = null,
    ) => {
      if (!boundaryElement?.isConnected) return;
      const lastThreshold = enteringPhoto ? lastEnterThreshold : lastExitThreshold;
      if (lastThreshold.element === boundaryElement && now - lastThreshold.time < THRESHOLD_COOLDOWN_MS) {
        return;
      }

      const visibleRect = getVisiblePhotoRect(boundaryElement);
      if (!visibleRect) return;

      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      const pageRect = {
        left: visibleRect.left + scrollX,
        right: visibleRect.right + scrollX,
        top: visibleRect.top + scrollY,
        bottom: visibleRect.bottom + scrollY,
      };

      let segPrevX = prevPageX;
      let segPrevY = prevPageY;
      let segNextX = nextPageX;
      let segNextY = nextPageY;

      if (rawPoints && rawPoints.length > 0) {
        const crossing = findRectCrossingSegment(prevPageX, prevPageY, rawPoints, pageRect, enteringPhoto);
        if (crossing) {
          segPrevX = crossing.x0;
          segPrevY = crossing.y0;
          segNextX = crossing.x1;
          segNextY = crossing.y1;
        }
      }

      const prevInside = pointInsideRect(segPrevX, segPrevY, pageRect);
      const nextInside = pointInsideRect(segNextX, segNextY, pageRect);

      let hit = null;
      if (enteringPhoto) {
        if (!nextInside && distanceOutsideRect(segNextX, segNextY, pageRect) > 2) return;
        if (prevInside) {
          if (distanceInsideRectEdge(segPrevX, segPrevY, pageRect) > 12) return;
          hit = snapPointToRectEdge(segPrevX, segPrevY, pageRect);
        } else {
          hit = resolveRectBoundaryCrossing(segPrevX, segPrevY, segNextX, segNextY, pageRect, true);
        }
      } else {
        if (nextInside && distanceInsideRectEdge(segNextX, segNextY, pageRect) > 2) return;
        if (!prevInside) {
          if (distanceOutsideRect(segPrevX, segPrevY, pageRect) > 12) return;
          hit = snapPointToRectEdge(segPrevX, segPrevY, pageRect);
        } else if (nextInside) {
          hit = snapPointToRectEdge(segNextX, segNextY, pageRect);
        } else {
          hit = resolveRectBoundaryCrossing(segPrevX, segPrevY, segNextX, segNextY, pageRect, false);
        }
      }

      if (enteringPhoto) {
        lastEnterThreshold = { time: now, element: boundaryElement };
      } else {
        lastExitThreshold = { time: now, element: boundaryElement };
      }

      pushMote(
        createThresholdPortal(
          hit.x,
          hit.y,
          lastVelocityX,
          lastVelocityY,
          currentPalette(),
          now,
          enteringPhoto,
        ),
      );
      if (enteringPhoto) {
        if (trailEnabledRef.current && !pointInsideAnyRect(hit.x, hit.y, cachedPhotoRects)) {
          lastPhotoRectScanTime = 0;
        }
        waterRippleEngine.triggerRipple(
          boundaryElement,
          hit.x - scrollX,
          hit.y - scrollY,
          lastVelocityX,
          lastVelocityY,
          now,
        );
      }
    };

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
      lastPhotoRectScanTime = 0;
    };

    const invalidatePhotoRects = () => {
      lastPhotoRectScanTime = 0;
      cachedPhotoRects = [];
      targetOverPhoto = false;
      activePhotoElement = null;
      lastEnterThreshold = { time: -Infinity, element: null };
      lastExitThreshold = { time: -Infinity, element: null };
      waterRippleEngine.clearAll();
    };

    const handleContentMotionRelease = () => {
      lastPhotoRectScanTime = 0;
    };

    const stopAndClear = () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
        frameId = null;
      }
      waterRippleEngine.clearAll();
      scrollDirty = false;
      pointerInside = false;
      pointerSuppressed = false;
      photoDepth = 0;
      targetOverPhoto = false;
      activePhotoElement = null;
      lastEnterThreshold = { time: -Infinity, element: null };
      lastExitThreshold = { time: -Infinity, element: null };
      pendingSamples.length = 0;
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
          const prevPageX = targetPageX;
          const prevPageY = targetPageY;
          targetPageX = clientX + scrollX;
          targetPageY = clientY + scrollY;

          if (scrollJump > SCROLL_JUMP_THRESHOLD_PX) {
            trailAnchor = { x: targetPageX, y: targetPageY };
            pendingSamples.length = 0;
            lastVelocityX = 0;
            lastVelocityY = 0;
            lastHitTestPageX = targetPageX;
            lastHitTestPageY = targetPageY;
            moteDistanceAccumulator = 0;
            activePhotoElement = null;
          } else if (scrollJump >= 0.5) {
            if (now - lastScrollHitTestTime >= SCROLL_HIT_TEST_INTERVAL_MS) {
              lastScrollHitTestTime = now;
              const hoveredElement = document.elementFromPoint?.(clientX, clientY);
              if (hoveredElement?.closest?.(SUPPRESSED_SURFACE_SELECTOR)) {
                pointerSuppressed = true;
                pendingSamples.length = 0;
                activePhotoElement = null;
              } else {
                const nextPhotoElement = resolveHoveredPhotoElement(hoveredElement, clientX, clientY);
                const nextOverPhoto = Boolean(nextPhotoElement);
                if (!pointerSuppressed) {
                  if (nextOverPhoto !== targetOverPhoto) {
                    const boundaryElement = nextOverPhoto ? nextPhotoElement : activePhotoElement;
                    emitThresholdPortal(
                      lastHitTestPageX,
                      lastHitTestPageY,
                      targetPageX,
                      targetPageY,
                      boundaryElement,
                      nextOverPhoto,
                      now,
                    );
                  } else if (
                    nextOverPhoto
                    && activePhotoElement
                    && nextPhotoElement
                    && activePhotoElement !== nextPhotoElement
                  ) {
                    emitThresholdPortal(
                      lastHitTestPageX,
                      lastHitTestPageY,
                      targetPageX,
                      targetPageY,
                      activePhotoElement,
                      false,
                      now,
                    );
                    emitThresholdPortal(
                      lastHitTestPageX,
                      lastHitTestPageY,
                      targetPageX,
                      targetPageY,
                      nextPhotoElement,
                      true,
                      now,
                    );
                  }
                }
                pointerSuppressed = false;
                targetInteractive = Boolean(hoveredElement?.closest?.(INTERACTIVE_SELECTOR));
                targetOverPhoto = nextOverPhoto;
                activePhotoElement = nextPhotoElement;
              }
              lastHitTestPageX = targetPageX;
              lastHitTestPageY = targetPageY;
            }

            if (!pointerSuppressed) {
              const scrollSpeed = Math.min(MAX_POINTER_SPEED_PX, scrollJump / dt);
              const invJump = 1 / scrollJump;
              lastVelocityX = (targetPageX - prevPageX) * invJump * scrollSpeed;
              lastVelocityY = (targetPageY - prevPageY) * invJump * scrollSpeed;
              if (trailEnabledRef.current) {
                pendingSamples.push({
                  x: targetPageX,
                  y: targetPageY,
                  vx: lastVelocityX,
                  vy: lastVelocityY,
                  speed: scrollSpeed,
                });
              } else {
                trailAnchor = { x: targetPageX, y: targetPageY };
                moteDistanceAccumulator = 0;
              }
              lastMoveTime = now;
            }
          }
        }
      }

      const desiredPhotoDepth = targetOverPhoto ? 1 : 0;
      photoDepth += (desiredPhotoDepth - photoDepth) * (1 - Math.exp(-9 * dt));
      if (Math.abs(desiredPhotoDepth - photoDepth) < 0.005) {
        photoDepth = desiredPhotoDepth;
      }

      if (lastDirtyRect) {
        ctx.clearRect(lastDirtyRect.x, lastDirtyRect.y, lastDirtyRect.w, lastDirtyRect.h);
        lastDirtyRect = null;
      }

      const hasMaskedMotes = motes.some((item) => item.layer !== "portal");
      if (
        ((trailEnabledRef.current && pendingSamples.length > 0) || hasMaskedMotes)
        && (lastPhotoRectScanTime === 0 || now - lastPhotoRectScanTime >= PHOTO_RECT_CACHE_TTL_MS)
      ) {
        cachedPhotoRects = collectVisiblePhotoPageRects(scrollX, scrollY, width, height);
        lastPhotoRectScanTime = now;
      }

      if (trailEnabledRef.current && pendingSamples.length > 0 && !pointerSuppressed) {
        const palette = currentPalette();
        const baseStep = MOTE_SPAWN_DISTANCE_PX + photoDepth * 5;
        const sampled = sampleTrailPath(
          trailAnchor,
          pendingSamples,
          moteDistanceAccumulator,
          (speed) => baseStep + Math.min(36, speed * 0.018),
          MAX_SPAWNS_PER_FRAME,
        );
        trailAnchor = sampled.endPoint;
        moteDistanceAccumulator = sampled.distanceAccumulator;
        pendingSamples.length = 0;

        for (let index = 0; index < sampled.spawns.length; index += 1) {
          const spawn = sampled.spawns[index];
          const inPhotoRealm = pointInsideAnyRect(spawn.x, spawn.y, cachedPhotoRects);
          pushMote(
            createMote(
              spawn.x,
              spawn.y,
              spawn.vx,
              spawn.vy,
              palette,
              now,
              targetInteractive,
              inPhotoRealm,
              photoDepth,
            ),
          );
        }
      } else if (pendingSamples.length > 0) {
        pendingSamples.length = 0;
      }

      if (motes.length > 0) {
        lastDirtyRect = renderMotes(
          ctx,
          motes,
          glintSprites,
          cachedPhotoRects,
          now,
          scrollX,
          scrollY,
          width,
          height,
        );
      }

      const depthSettling = trailEnabledRef.current && Math.abs(desiredPhotoDepth - photoDepth) > 0.01;
      if (pendingSamples.length > 0 || motes.length > 0 || scrollDirty || depthSettling) {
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
      const transitionPhase = document.documentElement.dataset.pageTransitionPhase;
      const inOpaqueTransition = transitionPhase === "sweep" || transitionPhase === "cover";
      const suppressed =
        event.buttons !== 0
        || inOpaqueTransition
        || document.documentElement.classList.contains("lightbox-open")
        || Boolean(targetElement?.closest?.(SUPPRESSED_SURFACE_SELECTOR));

      const prevPageX = targetPageX;
      const prevPageY = targetPageY;
      clientX = event.clientX;
      clientY = event.clientY;
      lastScrollX = window.scrollX;
      lastScrollY = window.scrollY;
      targetPageX = clientX + lastScrollX;
      targetPageY = clientY + lastScrollY;

      if (suppressed) {
        pointerInside = true;
        pointerSuppressed = true;
        pendingSamples.length = 0;
        targetOverPhoto = false;
        activePhotoElement = null;
        lastMoveTime = performance.now();
        return;
      }

      const now = performance.now();
      const wasSuppressed = pointerInside && pointerSuppressed;
      const shouldSnap = !pointerInside || pointerSuppressed;
      const coalesced = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : null;
      const rawPoints = [];

      if (!shouldSnap) {
        if (coalesced && coalesced.length > 0) {
          for (let index = 0; index < coalesced.length; index += 1) {
            const sample = coalesced[index];
            if (typeof sample.clientX === "number" && typeof sample.clientY === "number") {
              rawPoints.push({
                x: sample.clientX + lastScrollX,
                y: sample.clientY + lastScrollY,
              });
            }
          }
        }
        const lastRaw = rawPoints[rawPoints.length - 1];
        if (!lastRaw || Math.hypot(targetPageX - lastRaw.x, targetPageY - lastRaw.y) >= 0.5) {
          rawPoints.push({ x: targetPageX, y: targetPageY });
        }

        const dtMove = lastMoveTime > 0 ? Math.max(0.004, Math.min(0.05, (now - lastMoveTime) / 1000)) : 0.016;
        let batchDist = 0;
        let runX = prevPageX;
        let runY = prevPageY;
        for (let index = 0; index < rawPoints.length; index += 1) {
          const pt = rawPoints[index];
          batchDist += Math.hypot(pt.x - runX, pt.y - runY);
          runX = pt.x;
          runY = pt.y;
        }
        const batchSpeed = Math.min(MAX_POINTER_SPEED_PX, batchDist / dtMove);

        runX = prevPageX;
        runY = prevPageY;
        for (let index = 0; index < rawPoints.length; index += 1) {
          const pt = rawPoints[index];
          const dx = pt.x - runX;
          const dy = pt.y - runY;
          const dist = Math.hypot(dx, dy);
          if (dist < MIN_SAMPLE_STEP_PX && index < rawPoints.length - 1) continue;
          if (dist > 0.01) {
            const inv = 1 / dist;
            lastVelocityX = dx * inv * batchSpeed;
            lastVelocityY = dy * inv * batchSpeed;
            if (trailEnabledRef.current) {
              pendingSamples.push({
                x: pt.x,
                y: pt.y,
                vx: lastVelocityX,
                vy: lastVelocityY,
                speed: batchSpeed,
              });
            }
            runX = pt.x;
            runY = pt.y;
          }
        }
      }

      if (targetOverPhoto && activePhotoElement && !activePhotoElement.isConnected) {
        targetOverPhoto = false;
        activePhotoElement = null;
        lastPhotoRectScanTime = 0;
      }

      const nextPhotoElement = resolveHoveredPhotoElement(targetElement, clientX, clientY);
      const nextOverPhoto = Boolean(nextPhotoElement);

      if (wasSuppressed && nextOverPhoto) {
        const dtMove = lastMoveTime > 0 ? Math.max(0.004, Math.min(0.05, (now - lastMoveTime) / 1000)) : 0.016;
        const dx = targetPageX - prevPageX;
        const dy = targetPageY - prevPageY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01) {
          const speed = Math.min(MAX_POINTER_SPEED_PX, dist / dtMove);
          lastVelocityX = (dx / dist) * speed;
          lastVelocityY = (dy / dist) * speed;
        }
        emitThresholdPortal(
          prevPageX,
          prevPageY,
          targetPageX,
          targetPageY,
          nextPhotoElement,
          true,
          now,
        );
      } else if (!shouldSnap) {
        if (nextOverPhoto !== targetOverPhoto) {
          const boundaryElement = nextOverPhoto ? nextPhotoElement : activePhotoElement;
          emitThresholdPortal(
            prevPageX,
            prevPageY,
            targetPageX,
            targetPageY,
            boundaryElement,
            nextOverPhoto,
            now,
            rawPoints,
          );
        } else if (
          nextOverPhoto
          && activePhotoElement
          && nextPhotoElement
          && activePhotoElement !== nextPhotoElement
        ) {
          emitThresholdPortal(
            prevPageX,
            prevPageY,
            targetPageX,
            targetPageY,
            activePhotoElement,
            false,
            now,
            rawPoints,
          );
          emitThresholdPortal(
            prevPageX,
            prevPageY,
            targetPageX,
            targetPageY,
            nextPhotoElement,
            true,
            now,
            rawPoints,
          );
        }
      }

      targetInteractive = Boolean(targetElement?.closest?.(INTERACTIVE_SELECTOR));
      targetOverPhoto = nextOverPhoto;
      activePhotoElement = nextPhotoElement;
      lastHitTestPageX = targetPageX;
      lastHitTestPageY = targetPageY;
      lastScrollHitTestTime = now;
      lastMoveTime = now;
      pointerInside = true;
      pointerSuppressed = false;

      if (shouldSnap) {
        photoDepth = nextOverPhoto ? 1 : 0;
        trailAnchor = { x: targetPageX, y: targetPageY };
        pendingSamples.length = 0;
        lastVelocityX = 0;
        lastVelocityY = 0;
        moteDistanceAccumulator = 0;
      } else if (!trailEnabledRef.current) {
        trailAnchor = { x: targetPageX, y: targetPageY };
        moteDistanceAccumulator = 0;
      }

      if (trailEnabledRef.current || motes.length > 0 || scrollDirty) {
        ensureLoop();
      }
    };

    const handleScroll = () => {
      if (!pointerInside && motes.length === 0) return;
      scrollDirty = true;
      ensureLoop();
    };

    const handlePointerLeave = () => {
      pointerInside = false;
      pointerSuppressed = false;
      pendingSamples.length = 0;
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

    onTrailEnabledChangeRef.current = (nextEnabled) => {
      pendingSamples.length = 0;
      moteDistanceAccumulator = 0;
      trailAnchor = { x: targetPageX, y: targetPageY };
      if (nextEnabled) {
        photoDepth = targetOverPhoto ? 1 : 0;
        lastPhotoRectScanTime = 0;
      }
    };

    setCanvasSize();
    let warmUpHandle = null;
    if (!reducedMotionQuery?.matches && deviceEnv.hoverCapable) {
      if (typeof window.requestIdleCallback === "function") {
        warmUpHandle = { type: "idle", id: window.requestIdleCallback(() => waterRippleEngine.warmUp(), { timeout: 600 }) };
      } else {
        warmUpHandle = { type: "timeout", id: window.setTimeout(() => waterRippleEngine.warmUp(), 180) };
      }
    }
    document.addEventListener("pointermove", handlePointerMove, { passive: true, capture: true });
    document.addEventListener("pointerleave", handlePointerLeave, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("blur", handlePointerLeave);
    window.addEventListener("resize", setCanvasSize, { passive: true });
    window.addEventListener("hashchange", invalidatePhotoRects, { passive: true });
    window.addEventListener("hakune:content-motion-release", handleContentMotionRelease);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    reducedMotionQuery?.addEventListener?.("change", handleMotionOrPointerChange);

    return () => {
      onTrailEnabledChangeRef.current = null;
      if (warmUpHandle) {
        if (warmUpHandle.type === "idle") window.cancelIdleCallback?.(warmUpHandle.id);
        else window.clearTimeout(warmUpHandle.id);
      }
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("blur", handlePointerLeave);
      window.removeEventListener("resize", setCanvasSize);
      window.removeEventListener("hashchange", invalidatePhotoRects);
      window.removeEventListener("hakune:content-motion-release", handleContentMotionRelease);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      reducedMotionQuery?.removeEventListener?.("change", handleMotionOrPointerChange);
      unsubscribeDeviceEnv();
      stopAndClear();
      waterRippleEngine.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="cursor-trail" aria-hidden="true" />;
}
