import { useEffect, useMemo, useRef } from "react";
import { ArrowDownRight } from "@phosphor-icons/react";
import {
  INK_BLOOM_FONT_FAMILIES,
  INK_BLOOM_POSITIONS,
  normalizeInkBloomConfig,
} from "../../../../shared/layouts/collection-entry-style.js";
import { getDeviceEnvironment, subscribeDeviceEnvironment } from "../../../../shared/device-environment.js";

const POS_CLASSES = INK_BLOOM_POSITIONS.map((pos) => `pos-${pos}`);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smooth = (t) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const fx = (n) => n.toFixed(2);

const SAMPLE_W = 160;
const SAMPLE_H = 90;
const REFERENCE_STAGE_WIDTH = 1220;

function rgbToHueSat(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d < 0.008) return { h: 36, s: 0 };
  const l = (max + min) / 2;
  const s = l > 0.5 ? d / Math.max(0.001, 2 - max - min) : d / Math.max(0.001, max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return { h, s };
}

function createPhotoSampler() {
  let pixels = null;
  let naturalW = 16;
  let naturalH = 9;
  let ambientHue = 36;
  let ambientSat = 0.14;
  let canvas = null;
  let ctx = null;

  function loadFromImage(img) {
    if (!img || !img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) {
      pixels = null;
      return false;
    }
    try {
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.width = SAMPLE_W;
        canvas.height = SAMPLE_H;
        ctx = canvas.getContext("2d", { willReadFrequently: true });
      }
      if (!ctx) return false;
      naturalW = img.naturalWidth;
      naturalH = img.naturalHeight;
      ctx.clearRect(0, 0, SAMPLE_W, SAMPLE_H);
      ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H);
      pixels = ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;

      let cosSum = 0;
      let sinSum = 0;
      let weightSum = 0;
      let satSum = 0;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 16) {
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const { h, s } = rgbToHueSat(r, g, b);
        const midWeight = 1 - Math.abs(lum - 0.5) * 1.5;
        const w = Math.max(0, s * Math.max(0.15, midWeight));
        if (w > 0.02) {
          const rad = (h * Math.PI) / 180;
          cosSum += Math.cos(rad) * w;
          sinSum += Math.sin(rad) * w;
          weightSum += w;
        }
        satSum += s;
        count += 1;
      }
      if (weightSum > 0.05) {
        ambientHue = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
      } else {
        ambientHue = 36;
      }
      ambientSat = count > 0 ? clamp(satSum / count, 0.08, 0.45) : 0.14;
      return true;
    } catch {
      pixels = null;
      return false;
    }
  }

  function sampleRect(cx, cy, bw, bh, stageW, stageH) {
    if (!pixels || stageW <= 0 || stageH <= 0) {
      return { lum: 0.34, minLum: 0.25, maxLum: 0.45, spread: 0.2, hue: ambientHue, sat: ambientSat };
    }
    const scale = Math.max(stageW / naturalW, stageH / naturalH);
    const drawnW = naturalW * scale;
    const drawnH = naturalH * scale;
    const imgLeft = (stageW - drawnW) / 2;
    const imgTop = (stageH - drawnH) / 2;

    const halfW = Math.max(10, bw * 0.62);
    const halfH = Math.max(10, bh * 0.62);
    const u0 = clamp((cx - halfW - imgLeft) / drawnW, 0, 1);
    const u1 = clamp((cx + halfW - imgLeft) / drawnW, 0, 1);
    const v0 = clamp((cy - halfH - imgTop) / drawnH, 0, 1);
    const v1 = clamp((cy + halfH - imgTop) / drawnH, 0, 1);

    const x0 = clamp(Math.floor(u0 * (SAMPLE_W - 1)), 0, SAMPLE_W - 1);
    const x1 = clamp(Math.ceil(u1 * (SAMPLE_W - 1)), x0, SAMPLE_W - 1);
    const y0 = clamp(Math.floor(v0 * (SAMPLE_H - 1)), 0, SAMPLE_H - 1);
    const y1 = clamp(Math.ceil(v1 * (SAMPLE_H - 1)), y0, SAMPLE_H - 1);

    let lumSum = 0;
    let minLum = 1;
    let maxLum = 0;
    let cosSum = 0;
    let sinSum = 0;
    let chromaWeight = 0;
    let satSum = 0;
    let count = 0;

    for (let y = y0; y <= y1; y += 1) {
      const rowOffset = y * SAMPLE_W * 4;
      for (let x = x0; x <= x1; x += 1) {
        const idx = rowOffset + x * 4;
        const r = pixels[idx];
        const g = pixels[idx + 1];
        const b = pixels[idx + 2];
        const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        lumSum += lum;
        if (lum < minLum) minLum = lum;
        if (lum > maxLum) maxLum = lum;
        const { h, s } = rgbToHueSat(r, g, b);
        satSum += s;
        if (s > 0.04) {
          const rad = (h * Math.PI) / 180;
          cosSum += Math.cos(rad) * s;
          sinSum += Math.sin(rad) * s;
          chromaWeight += s;
        }
        count += 1;
      }
    }

    if (count === 0) {
      return { lum: 0.34, minLum: 0.25, maxLum: 0.45, spread: 0.2, hue: ambientHue, sat: ambientSat };
    }
    const lum = lumSum / count;
    const sat = clamp((satSum / count) * 0.75 + ambientSat * 0.25, 0.08, 0.65);
    const hue = chromaWeight > 0.08
      ? ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360
      : ambientHue;
    return {
      lum,
      minLum,
      maxLum,
      spread: Math.max(0, maxLum - minLum),
      hue,
      sat,
    };
  }

  return {
    loadFromImage,
    sampleRect,
    hasPixels: () => Boolean(pixels),
  };
}

function smoothSamples(samples) {
  const n = samples.length;
  if (n <= 1) return samples.map((s) => ({ ...s, smoothedLum: s.lum }));
  return samples.map((s, i) => {
    const prev = samples[Math.max(0, i - 1)].lum;
    const next = samples[Math.min(n - 1, i + 1)].lum;
    return {
      ...s,
      smoothedLum: prev * 0.24 + s.lum * 0.52 + next * 0.24,
    };
  });
}

function resolveGroupUseDarkInk(samples, inkTheme) {
  if (!samples.length) return inkTheme === "dark";
  let sumLum = 0;
  let minLum = 1;
  let maxLum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const l = samples[i].lum;
    sumLum += l;
    if (l < minLum) minLum = l;
    if (l > maxLum) maxLum = l;
  }
  const avgLum = sumLum / samples.length;
  if (inkTheme === "dark") {
    return !(avgLum < 0.24 && maxLum < 0.34);
  }
  if (inkTheme === "light") {
    return avgLum > 0.74 && minLum > 0.62;
  }
  return avgLum > 0.62;
}

function computeAdaptiveCharStyle(sample, useDarkInk, kind) {
  const { lum, spread, hue, sat } = sample;
  const h = Math.round(hue);
  if (!useDarkInk) {
    const s = Math.round(clamp(sat * 32, 6, 26));
    const l = Math.round(clamp(94 + (0.62 - lum) * 5, 93, 98));

    if (kind === "poem") {
      const shadowA = clamp(0.18 + spread * 0.24 + (lum > 0.4 ? (lum - 0.4) * 0.55 : 0), 0.18, 0.48);
      return {
        color: `hsla(${h}, ${s}%, ${l}%, 0.86)`,
        refractedColor: `hsla(${h}, ${Math.min(34, s + 4)}%, ${Math.min(99, l + 2)}%, 0.96)`,
        shadow: `0 2px 16px rgba(14, 13, 11, ${shadowA.toFixed(2)})`,
      };
    }

    const edgeLift = spread * 0.12;
    const midLift = lum > 0.36 ? (lum - 0.36) * 0.34 : (0.24 - Math.min(0.24, lum)) * 0.36;
    const baseAlpha = clamp(0.46 + midLift + edgeLift, 0.46, 0.66);
    const softShadowA = clamp(0.08 + spread * 0.16 + (lum > 0.42 ? (lum - 0.42) * 0.42 : 0), 0.08, 0.28);
    const shadow = `0 1px 12px rgba(14, 13, 11, ${softShadowA.toFixed(2)})`;

    if (kind === "outline") {
      return {
        color: "transparent",
        stroke: `hsla(${h}, ${s}%, ${l}%, ${clamp(baseAlpha + 0.08, 0.52, 0.74).toFixed(2)})`,
        shadow,
      };
    }
    return {
      color: `hsla(${h}, ${s}%, ${l}%, ${baseAlpha.toFixed(2)})`,
      stroke: "transparent",
      shadow,
    };
  }

  const s = Math.round(clamp(sat * 34, 10, 28));
  const l = Math.round(clamp(19 - (lum - 0.60) * 18, 11, 19));

  if (kind === "poem") {
    const haloA = clamp(0.26 + spread * 0.24 + (0.82 - Math.min(0.82, lum)) * 0.42, 0.26, 0.52);
    return {
      color: `hsla(${h}, ${s}%, ${l}%, 0.84)`,
      refractedColor: `hsla(${h}, ${Math.min(34, s + 4)}%, ${Math.max(8, l - 3)}%, 0.94)`,
      shadow: `0 1px 14px rgba(252, 249, 243, ${haloA.toFixed(2)})`,
    };
  }

  const baseAlpha = clamp(0.46 + (lum - 0.60) * 0.28 + spread * 0.12, 0.46, 0.66);
  const softHaloA = clamp(0.14 + spread * 0.18 + (0.68 - Math.min(0.68, lum)) * 0.35, 0.14, 0.36);
  const shadow = `0 1px 10px rgba(252, 249, 243, ${softHaloA.toFixed(2)})`;

  if (kind === "outline") {
    return {
      color: "transparent",
      stroke: `hsla(${h}, ${s}%, ${l}%, ${clamp(baseAlpha + 0.08, 0.52, 0.74).toFixed(2)})`,
      shadow,
    };
  }
  return {
    color: `hsla(${h}, ${s}%, ${l}%, ${baseAlpha.toFixed(2)})`,
    stroke: "transparent",
    shadow,
  };
}

function placeholderPhoto() {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">'
    + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
    + '<stop offset="0" stop-color="#4a4640"/><stop offset="1" stop-color="#1C1B19"/></linearGradient></defs>'
    + '<rect width="1600" height="900" fill="url(#g)"/>'
    + '<text x="800" y="460" fill="#8a857c" font-family="monospace" font-size="28" text-anchor="middle" letter-spacing="8">HAKUNE ARCHIVE</text></svg>';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function createInkBloomController(root, initialOptions) {
  const options = initialOptions || {};
  const tiltDeg = options.tiltDeg || 16;
  const embeddedInLink = !!options.embeddedInLink;
  const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const compactMq = window.matchMedia("(max-width: 768px)");
  let deviceEnv = getDeviceEnvironment();
  const isTouchReveal = () => !deviceEnv.hoverCapable || compactMq.matches;
  const ac = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: ac.signal });

  const baseImg = root.querySelector(".ukiyo-photo-base");
  const prismImg = root.querySelector(".ukiyo-prism-photo");
  const prismBand = root.querySelector(".ukiyo-prism-band");
  const rim = root.querySelector(".ukiyo-prism-rim");
  const rimGlass = rim.querySelector(".rim-glass");
  const rimL = rim.querySelector(".rim-l");
  const rimR = rim.querySelector(".rim-r");
  const watermark = root.querySelector(".ukiyo-watermark-plane.is-ambient");
  const watermarkRefracted = root.querySelector(".ukiyo-watermark-plane.is-refracted");
  const ambientBox = root.querySelector(".ukiyo-lyric-layer.is-ambient");
  const refractedBox = root.querySelector(".ukiyo-lyric-layer.is-refracted");
  const cueEl = root.querySelector(".ukiyo-ink-cue");

  const glyphs = [];
  const poemCols = [];
  const sampler = createPhotoSampler();
  let curInkTheme = "auto";
  let curOffsetX = 0;
  let curOffsetY = 0;
  let measuredPoemOx = 0;
  let measuredPoemOy = 0;

  function setPoemOffset(ox, oy) {
    curOffsetX = Math.round(Number(ox) || 0);
    curOffsetY = Math.round(Number(oy) || 0);
    root.style.setProperty("--ib-poem-offset-x", `${curOffsetX}px`);
    root.style.setProperty("--ib-poem-offset-y", `${curOffsetY}px`);
  }

  function appendGlyphText(parentA, parentB, str) {
    const colGlyphs = [];
    Array.from(str).forEach((ch) => {
      const a = document.createElement("span");
      a.className = "ink-glyph";
      a.textContent = ch === " " ? "\u00A0" : ch;
      a.setAttribute("aria-hidden", "true");
      const b = a.cloneNode(true);
      parentA.appendChild(a);
      parentB.appendChild(b);
      const item = { a, b, x: 0, y: 0, baseX: 0, baseY: 0, w: 22, h: 22, val: 0, shown: -1 };
      glyphs.push(item);
      colGlyphs.push(item);
    });
    return colGlyphs;
  }

  function buildPoem(lines) {
    glyphs.length = 0;
    poemCols.length = 0;
    ambientBox.textContent = "";
    refractedBox.textContent = "";
    const safeLines = Array.isArray(lines) ? lines : [];

    ambientBox.setAttribute("aria-label", safeLines.join(" "));

    safeLines.forEach((line) => {
      const colA = document.createElement("div");
      const colR = document.createElement("div");
      colA.className = colR.className = "ib-poem-col";
      const colGlyphs = appendGlyphText(colA, colR, line);
      poemCols.push(colGlyphs);
      ambientBox.appendChild(colA);
      refractedBox.appendChild(colR);
    });
  }

  function applyPoemStyle(style) {
    if (!style) return;
    const orient = style.orientation === "horizontal" ? "horizontal" : "vertical";
    const posClass = POS_CLASSES.includes(`pos-${style.position}`) ? `pos-${style.position}` : "pos-top-right";

    [ambientBox, refractedBox].forEach((box) => {
      box.classList.toggle("is-vertical", orient === "vertical");
      box.classList.toggle("is-horizontal", orient === "horizontal");
      POS_CLASSES.forEach((cls) => box.classList.remove(cls));
      box.classList.add(posClass);
    });

    if (style.font && INK_BLOOM_FONT_FAMILIES[style.font]) {
      root.style.setProperty("--ib-poem-font", INK_BLOOM_FONT_FAMILIES[style.font]);
      const isItalic = style.font === "cormorant";
      ambientBox.style.fontStyle = isItalic ? "italic" : "normal";
      refractedBox.style.fontStyle = isItalic ? "italic" : "normal";
    }
    if (typeof style.size === "number" && style.size > 0) {
      root.style.setProperty("--ib-poem-size", `${style.size}px`);
    }
    if (typeof style.tracking === "number") {
      root.style.setProperty("--ib-poem-tracking", `${style.tracking}em`);
    }
    if (typeof style.gap === "number" && style.gap >= 0) {
      root.style.setProperty("--ib-col-gap", `${style.gap}px`);
    }
    if (style.inkTheme) {
      curInkTheme = style.inkTheme;
      root.classList.toggle("is-dark-ink", style.inkTheme === "dark");
      root.classList.toggle("is-auto-ink", style.inkTheme === "auto");
    }
    if (typeof style.offsetX === "number" || typeof style.offsetY === "number") {
      setPoemOffset(
        typeof style.offsetX === "number" ? style.offsetX : curOffsetX,
        typeof style.offsetY === "number" ? style.offsetY : curOffsetY,
      );
    }
  }

  const wmNodes = new Map();
  let lastWmStructureKey = "";
  let dragMode = "";
  let dragWmIndex = -1;
  let dragWmSlot = "";
  let activeTarget = { type: "poem", index: -1, slot: "" };

  function setWatermarks(list) {
    const safeList = Array.isArray(list) ? list : [];
    const structureKey = JSON.stringify(
      safeList.map((item) => (
        item && item.visible !== false && String(item.text || "").trim()
          ? [item.slot || "", item.text, item.style, item.pos]
          : null
      )),
    );

    if (structureKey === lastWmStructureKey) {
      safeList.forEach((item, index) => {
        const entry = wmNodes.get(index);
        if (!entry) return;
        const ox = Math.round(Number(item.offsetX) || 0);
        const oy = Math.round(Number(item.offsetY) || 0);
        entry.offsetX = ox;
        entry.offsetY = oy;
        entry.el.style.setProperty("--ib-wm-x", `${ox}px`);
        entry.el.style.setProperty("--ib-wm-y", `${oy}px`);
        entry.refEl.style.setProperty("--ib-wm-x", `${ox}px`);
        entry.refEl.style.setProperty("--ib-wm-y", `${oy}px`);
        entry.el.classList.toggle("is-dragging", dragMode === "watermark" && dragWmIndex === index);
      });
      return;
    }

    lastWmStructureKey = structureKey;
    watermark.textContent = "";
    watermarkRefracted.textContent = "";
    wmNodes.clear();

    safeList.forEach((item, index) => {
      if (!item || item.visible === false || !String(item.text || "").trim()) return;
      const span = document.createElement("span");
      const refSpan = document.createElement("span");
      const st = ["mincho", "outline", "italic", "mono"].includes(item.style) ? item.style : "mincho";
      const ps = [
        "top-left",
        "mid-left",
        "bottom-left",
        "bottom-left-sub",
        "top-right",
        "bottom-right",
        "center",
      ].includes(item.pos)
        ? item.pos
        : "top-left";
      const ox = Math.round(Number(item.offsetX) || 0);
      const oy = Math.round(Number(item.offsetY) || 0);
      span.className = refSpan.className = `ib-wm ib-wm--${st} ib-wm-pos--${ps}`;
      span.dataset.wmIndex = String(index);
      if (item.slot) span.dataset.wmSlot = item.slot;
      span.style.setProperty("--ib-wm-x", `${ox}px`);
      span.style.setProperty("--ib-wm-y", `${oy}px`);
      refSpan.style.setProperty("--ib-wm-x", `${ox}px`);
      refSpan.style.setProperty("--ib-wm-y", `${oy}px`);
      if (dragMode === "watermark" && dragWmIndex === index) span.classList.add("is-dragging");

      const chars = [];
      Array.from(String(item.text)).forEach((ch) => {
        const charEl = document.createElement("span");
        charEl.className = "ib-wm-char";
        charEl.textContent = ch === " " ? "\u00A0" : ch;
        const refCharEl = charEl.cloneNode(true);
        span.appendChild(charEl);
        refSpan.appendChild(refCharEl);
        chars.push({ el: charEl, refEl: refCharEl, baseX: 0, baseY: 0, w: 18, h: 18 });
      });

      watermark.appendChild(span);
      watermarkRefracted.appendChild(refSpan);
      wmNodes.set(index, {
        el: span,
        refEl: refSpan,
        index,
        slot: item.slot || "",
        style: st,
        chars,
        offsetX: ox,
        offsetY: oy,
        measuredOx: ox,
        measuredOy: oy,
      });
    });
  }

  let W = 1;
  let H = 1;
  let stageScale = 1;
  let tx = 0.5;
  let ty = 0.5;
  let cx = 0.5;
  let cy = 0.5;
  let env = 0;
  let hover = false;
  let touching = false;
  let activeTouchId = -1;
  let pinned = !!options.pinned;
  let kbd = false;
  let draggable = !embeddedInLink && !!options.draggable;
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOrigX = 0;
  let dragOrigY = 0;
  let dragPointerId = -1;
  let visible = true;
  let destroyed = false;
  let raf = 0;
  let lastState = "";
  let lastOffset = "";
  let lastPoemKey = "";

  root.classList.toggle("is-draggable", draggable);

  function syncClasses() {
    root.classList.toggle("is-active", hover || touching || pinned || kbd || dragging);
    root.classList.toggle("is-mobile-reveal", compactMq.matches);
    root.classList.toggle("is-touch-reveal", isTouchReveal());
  }

  on(compactMq, "change", () => {
    syncClasses();
    measure();
    wake();
  });

  const unsubscribeDeviceEnv = subscribeDeviceEnvironment((nextEnv) => {
    deviceEnv = nextEnv;
    if (!nextEnv.hoverCapable) hover = false;
    syncClasses();
    wake();
  });

  function wake() {
    if (!raf && !destroyed && visible) raf = requestAnimationFrame(frame);
  }

  function applyDynamicColors() {
    if (!sampler.hasPixels()) return;
    const poemDx = (curOffsetX - measuredPoemOx) * stageScale;
    const poemDy = (curOffsetY - measuredPoemOy) * stageScale;

    for (let c = 0; c < poemCols.length; c += 1) {
      const col = poemCols[c];
      const rawSamples = col.map((g) => {
        const gx = g.baseX + poemDx;
        const gy = g.baseY + poemDy;
        g.x = gx;
        g.y = gy;
        return sampler.sampleRect(gx, gy, g.w, g.h, W, H);
      });
      const smoothed = smoothSamples(rawSamples);
      const colUseDark = resolveGroupUseDarkInk(smoothed, curInkTheme);
      for (let i = 0; i < col.length; i += 1) {
        const g = col[i];
        const st = computeAdaptiveCharStyle(smoothed[i], colUseDark, "poem");
        g.a.style.color = st.color;
        g.a.style.textShadow = st.shadow;
        g.b.style.color = st.refractedColor;
        g.b.style.textShadow = st.shadow;
      }
    }

    wmNodes.forEach((entry) => {
      const dx = (entry.offsetX - entry.measuredOx) * stageScale;
      const dy = (entry.offsetY - entry.measuredOy) * stageScale;
      const rawSamples = entry.chars.map((ch) => (
        sampler.sampleRect(ch.baseX + dx, ch.baseY + dy, ch.w, ch.h, W, H)
      ));
      const smoothed = smoothSamples(rawSamples);
      const wmUseDark = resolveGroupUseDarkInk(smoothed, curInkTheme);
      for (let i = 0; i < entry.chars.length; i += 1) {
        const ch = entry.chars[i];
        const st = computeAdaptiveCharStyle(smoothed[i], wmUseDark, entry.style);
        ch.el.style.setProperty("--ib-char-color", st.color);
        ch.el.style.setProperty("--ib-char-stroke", st.stroke);
        ch.el.style.setProperty("--ib-char-shadow", st.shadow);
        ch.refEl.style.setProperty("--ib-char-color", st.color);
        ch.refEl.style.setProperty("--ib-char-stroke", st.stroke);
        ch.refEl.style.setProperty("--ib-char-shadow", st.shadow);
      }
    });

    if (cueEl) {
      const cr = cueEl.getBoundingClientRect();
      const rr = root.getBoundingClientRect();
      const cx = cr.left - rr.left + cr.width / 2;
      const cy = cr.top - rr.top + cr.height / 2;
      const cueSample = sampler.sampleRect(cx, cy, Math.max(48, cr.width), Math.max(20, cr.height), W, H);
      const cueUseDark = resolveGroupUseDarkInk([cueSample], curInkTheme);
      const cueStyle = computeAdaptiveCharStyle({ ...cueSample, smoothedLum: cueSample.lum }, cueUseDark, "poem");
      cueEl.style.setProperty("--ib-cue-color", cueStyle.color);
      cueEl.style.setProperty("--ib-cue-shadow", cueStyle.shadow);
    }
  }

  function measure() {
    const r = root.getBoundingClientRect();
    W = r.width || 1;
    H = r.height || 1;
    stageScale = compactMq.matches ? 0 : clamp(W / REFERENCE_STAGE_WIDTH, 0.36, 1.35);
    root.style.setProperty("--ib-stage-scale", stageScale.toFixed(4));
    rim.setAttribute("viewBox", `0 0 ${fx(W)} ${fx(H)}`);
    measuredPoemOx = curOffsetX;
    measuredPoemOy = curOffsetY;
    for (let i = 0; i < glyphs.length; i += 1) {
      const gr = glyphs[i].a.getBoundingClientRect();
      const gx = gr.left - r.left + gr.width / 2;
      const gy = gr.top - r.top + gr.height / 2;
      glyphs[i].x = gx;
      glyphs[i].y = gy;
      glyphs[i].baseX = gx;
      glyphs[i].baseY = gy;
      glyphs[i].w = Math.max(14, gr.width);
      glyphs[i].h = Math.max(14, gr.height);
    }
    wmNodes.forEach((entry) => {
      entry.measuredOx = entry.offsetX;
      entry.measuredOy = entry.offsetY;
      for (let i = 0; i < entry.chars.length; i += 1) {
        const ch = entry.chars[i];
        const cr = ch.el.getBoundingClientRect();
        ch.baseX = cr.left - r.left + cr.width / 2;
        ch.baseY = cr.top - r.top + cr.height / 2;
        ch.w = Math.max(12, cr.width);
        ch.h = Math.max(12, cr.height);
      }
    });
    applyDynamicColors();
    wake();
  }

  function frame() {
    raf = 0;
    if (destroyed || !visible) return;

    const reduce = reduceMq.matches;
    const active = hover || touching || pinned || kbd || dragging;
    const k = reduce ? 1 : 0.09;
    let moving = false;

    cx += (tx - cx) * k;
    cy += (ty - cy) * k;
    if (Math.abs(tx - cx) < 0.0005) cx = tx;
    else moving = true;
    if (Math.abs(ty - cy) < 0.0005) cy = ty;
    else moving = true;

    const envTarget = active ? 1 : 0;
    env += (envTarget - env) * (reduce ? 1 : 0.05);
    if (Math.abs(envTarget - env) < 0.002) env = envTarget;
    else moving = true;

    const nx = (cx - 0.5) * 2;
    const ny = (cy - 0.5) * 2;

    const halfW = Math.max(W * (0.115 + env * 0.025), 46);
    const centerPx = W * (0.52 + nx * 0.28);
    const slant = Math.tan((tiltDeg * Math.PI) / 180) * H / 2;
    const tl = centerPx - halfW + slant;
    const tr = centerPx + halfW + slant;
    const br = centerPx + halfW - slant;
    const bl = centerPx - halfW - slant;

    prismBand.style.clipPath =
      `polygon(${fx(tl)}px 0px,${fx(tr)}px 0px,${fx(br)}px ${fx(H)}px,${fx(bl)}px ${fx(H)}px)`;
    rimGlass.setAttribute("points", `${fx(tl)},0 ${fx(tr)},0 ${fx(br)},${fx(H)} ${fx(bl)},${fx(H)}`);
    rimL.setAttribute("x1", fx(tl));
    rimL.setAttribute("y1", "0");
    rimL.setAttribute("x2", fx(bl));
    rimL.setAttribute("y2", fx(H));
    rimR.setAttribute("x1", fx(tr));
    rimR.setAttribute("y1", "0");
    rimR.setAttribute("x2", fx(br));
    rimR.setAttribute("y2", fx(H));

    const compactLayout = compactMq.matches;
    const touchReveal = isTouchReveal();
    const sx = reduce ? 0 : (compactLayout ? Math.min(10, W * 0.015) : Math.min(14, W * 0.02));
    const sy = reduce ? 0 : (compactLayout ? Math.min(6, H * 0.015) : Math.min(9, H * 0.02));
    const prismScale = compactLayout ? 1.04 : 1.06;
    prismImg.style.transform = `translate3d(${fx(-nx * sx)}px,${fx(-ny * sy)}px,0) scale(${prismScale})`;

    const floatAmp = (reduce || dragging) ? 0 : 1;
    const wmFx = nx * 22 * stageScale * floatAmp;
    const wmFy = ny * 14 * stageScale * floatAmp;
    watermark.style.transform = floatAmp ? `translate3d(${fx(wmFx)}px,${fx(wmFy)}px,0)` : "";
    const wmRefFx = wmFx - nx * sx * 0.72 * floatAmp;
    const wmRefFy = wmFy - ny * sy * 0.72 * floatAmp;
    const wmRefScale = compactLayout ? 1.016 : 1.028;
    watermarkRefracted.style.transform = floatAmp
      ? `translate3d(${fx(wmRefFx)}px,${fx(wmRefFy)}px,0) scale(${wmRefScale})`
      : (touchReveal ? `scale(${wmRefScale})` : "");

    const poemFx = nx * 13 * stageScale * floatAmp;
    const poemFy = ny * 8.5 * stageScale * floatAmp;
    const refractedFx = nx * 17 * stageScale * floatAmp;
    const refractedFy = ny * 11 * stageScale * floatAmp;
    ambientBox.style.setProperty("--ib-poem-float-x", `${fx(poemFx)}px`);
    ambientBox.style.setProperty("--ib-poem-float-y", `${fx(poemFy)}px`);
    refractedBox.style.setProperty("--ib-poem-float-x", `${fx(refractedFx)}px`);
    refractedBox.style.setProperty("--ib-poem-float-y", `${fx(refractedFy)}px`);

    const alwaysRevealPoem = touchReveal;
    const R = clamp(W * 0.3, 160, 340);
    const px = cx * W;
    const py = cy * H;
    for (let i = 0; i < glyphs.length; i += 1) {
      const g = glyphs[i];
      const prox = smooth(1 - Math.hypot(px - g.x, py - g.y) / R);
      const off = slant * (1 - (2 * g.y) / H);
      const edge = Math.min(g.x - (centerPx - halfW + off), (centerPx + halfW + off) - g.x);
      const cover = smooth(edge / 40 + 0.5);
      const target = (pinned || dragging || alwaysRevealPoem) ? 1 : env * Math.max(prox, cover * 0.92);

      const rate = reduce ? 1 : (target > g.val ? 0.14 : 0.03);
      g.val += (target - g.val) * rate;
      if (Math.abs(target - g.val) < 0.002) g.val = target;
      else moving = true;

      if (g.val !== g.shown) {
        g.shown = g.val;
        const e = 1 - (1 - g.val) * (1 - g.val);
        const blur = reduce ? 0 : (1 - e) * 8;
        const dy = reduce ? 0 : (1 - e) * 8;
        const sc = reduce ? 1 : 1 + (1 - e) * 0.04;
        const tf = `translate3d(0,${fx(dy)}px,0) scale(${sc.toFixed(4)})`;
        const fl = blur > 0.01 ? `blur(${fx(blur)}px)` : "none";
        g.a.style.opacity = (e * 0.9).toFixed(3);
        g.a.style.filter = fl;
        g.a.style.transform = tf;
        g.b.style.opacity = e.toFixed(3);
        g.b.style.filter = fl;
        g.b.style.transform = tf;
      }
    }

    const state = dragging ? "dragging" : (pinned ? "pinned" : (active ? "active" : "idle"));
    const offset = (nx * 28).toFixed(1);
    if (state !== lastState || offset !== lastOffset) {
      lastState = state;
      lastOffset = offset;
      if (typeof options.onStateChange === "function") {
        options.onStateChange({ state, offset, pinned });
      }
    }

    if (moving) raf = requestAnimationFrame(frame);
  }

  function setPointer(e) {
    const r = root.getBoundingClientRect();
    tx = clamp((e.clientX - r.left) / (r.width || 1), 0, 1);
    ty = clamp((e.clientY - r.top) / (r.height || 1), 0, 1);
  }

  function emitOffset() {
    if (typeof options.onOffsetChange === "function") {
      options.onOffsetChange({ offsetX: curOffsetX, offsetY: curOffsetY });
    }
  }

  function emitWatermarkOffset(index, slot, offsetX, offsetY) {
    if (typeof options.onWatermarkOffsetChange === "function") {
      options.onWatermarkOffsetChange({ index, slot, offsetX, offsetY });
    }
  }

  function updateWatermarkNodeOffset(index, ox, oy) {
    const entry = wmNodes.get(index);
    if (!entry) return;
    entry.offsetX = Math.round(Number(ox) || 0);
    entry.offsetY = Math.round(Number(oy) || 0);
    entry.el.style.setProperty("--ib-wm-x", `${entry.offsetX}px`);
    entry.el.style.setProperty("--ib-wm-y", `${entry.offsetY}px`);
    entry.refEl.style.setProperty("--ib-wm-x", `${entry.offsetX}px`);
    entry.refEl.style.setProperty("--ib-wm-y", `${entry.offsetY}px`);
    applyDynamicColors();
  }

  function endDrag() {
    if (!dragging) return;
    dragging = false;
    dragMode = "";
    if (dragWmIndex !== -1) {
      const entry = wmNodes.get(dragWmIndex);
      if (entry) entry.el.classList.remove("is-dragging");
    }
    dragWmIndex = -1;
    dragWmSlot = "";
    root.classList.remove("is-dragging-poem");
    root.classList.remove("is-dragging-wm");
    if (dragPointerId !== -1 && root.hasPointerCapture && root.hasPointerCapture(dragPointerId)) {
      try { root.releasePointerCapture(dragPointerId); } catch {}
    }
    dragPointerId = -1;
    syncClasses();
    wake();
  }

  function leave() {
    if (dragging) return;
    hover = false;
    syncClasses();
    wake();
  }

  function setPinned(value) {
    pinned = !!value;
    syncClasses();
    wake();
  }

  on(root, "pointerdown", (e) => {
    if (e.pointerType === "touch" && !draggable) {
      touching = true;
      activeTouchId = e.pointerId;
      setPointer(e);
      syncClasses();
      wake();
      return;
    }
    if (!draggable || e.button !== 0) return;
    const hitWm = e.target && typeof e.target.closest === "function" ? e.target.closest(".ib-wm") : null;
    dragging = true;
    dragPointerId = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;

    if (hitWm && watermark.contains(hitWm)) {
      const idx = Number(hitWm.dataset.wmIndex);
      const entry = wmNodes.get(idx);
      dragMode = "watermark";
      dragWmIndex = idx;
      dragWmSlot = hitWm.dataset.wmSlot || "";
      dragOrigX = entry ? entry.offsetX : 0;
      dragOrigY = entry ? entry.offsetY : 0;
      activeTarget = { type: "watermark", index: idx, slot: dragWmSlot };
      hitWm.classList.add("is-dragging");
      root.classList.add("is-dragging-wm");
    } else {
      dragMode = "poem";
      dragWmIndex = -1;
      dragWmSlot = "";
      dragOrigX = curOffsetX;
      dragOrigY = curOffsetY;
      activeTarget = { type: "poem", index: -1, slot: "" };
      root.classList.add("is-dragging-poem");
    }

    if (root.setPointerCapture) {
      try { root.setPointerCapture(e.pointerId); } catch {}
    }
    setPointer(e);
    syncClasses();
    wake();
  });

  on(root, "pointerenter", (e) => {
    if (e.pointerType === "touch") {
      if (!dragging) {
        touching = true;
        activeTouchId = e.pointerId;
      }
      setPointer(e);
      syncClasses();
      wake();
      return;
    }
    hover = true;
    setPointer(e);
    syncClasses();
    wake();
  });

  on(root, "pointermove", (e) => {
    if (e.pointerType === "touch" && !dragging) {
      if (activeTouchId !== -1 && e.pointerId !== activeTouchId) return;
      touching = true;
      activeTouchId = e.pointerId;
      setPointer(e);
      syncClasses();
      wake();
      return;
    }
    if (!hover && e.pointerType !== "touch") {
      hover = true;
      syncClasses();
    }
    setPointer(e);
    if (dragging) {
      const invScale = stageScale > 0 ? 1 / stageScale : 1;
      if (dragMode === "watermark" && dragWmIndex !== -1) {
        const entry = wmNodes.get(dragWmIndex);
        const nextX = clamp(dragOrigX + Math.round((e.clientX - dragStartX) * invScale), -600, 600);
        const nextY = clamp(dragOrigY + Math.round((e.clientY - dragStartY) * invScale), -450, 450);
        if (!entry || nextX !== entry.offsetX || nextY !== entry.offsetY) {
          updateWatermarkNodeOffset(dragWmIndex, nextX, nextY);
          emitWatermarkOffset(dragWmIndex, dragWmSlot, nextX, nextY);
        }
      } else {
        const nextX = clamp(dragOrigX + Math.round((e.clientX - dragStartX) * invScale), -500, 500);
        const nextY = clamp(dragOrigY + Math.round((e.clientY - dragStartY) * invScale), -400, 400);
        if (nextX !== curOffsetX || nextY !== curOffsetY) {
          setPoemOffset(nextX, nextY);
          measure();
          emitOffset();
        }
      }
    }
    wake();
  });

  on(root, "pointerup", (e) => {
    endDrag();
    if (e.pointerType === "touch" && (activeTouchId === -1 || e.pointerId === activeTouchId)) {
      touching = false;
      activeTouchId = -1;
      syncClasses();
      wake();
    }
  });
  on(root, "pointerleave", (e) => {
    if (e.pointerType === "touch") {
      if (dragging) return;
      if (activeTouchId === -1 || e.pointerId === activeTouchId) {
        touching = false;
        activeTouchId = -1;
        syncClasses();
        wake();
      }
      return;
    }
    leave();
  });
  on(root, "pointercancel", () => {
    endDrag();
    touching = false;
    activeTouchId = -1;
    leave();
  });

  if (embeddedInLink) {
    const parentLink = root.closest("a");
    if (parentLink) {
      on(parentLink, "focus", () => {
        kbd = parentLink.matches(":focus-visible");
        syncClasses();
        wake();
      });
      on(parentLink, "blur", () => {
        kbd = false;
        syncClasses();
        wake();
      });
    }
  } else {
    on(root, "dblclick", () => setPinned(!pinned));
    root.setAttribute("tabindex", "0");
    on(root, "focus", () => {
      kbd = root.matches(":focus-visible");
      syncClasses();
      wake();
    });
    on(root, "blur", () => {
      kbd = false;
      syncClasses();
      wake();
    });
    on(root, "keydown", (e) => {
      if (draggable && e.shiftKey && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        const step = e.altKey ? 16 : 4;
        const dx = e.key === "ArrowLeft" ? -step : (e.key === "ArrowRight" ? step : 0);
        const dy = e.key === "ArrowUp" ? -step : (e.key === "ArrowDown" ? step : 0);
        if (activeTarget.type === "watermark" && wmNodes.has(activeTarget.index)) {
          const entry = wmNodes.get(activeTarget.index);
          const nextX = clamp(entry.offsetX + dx, -600, 600);
          const nextY = clamp(entry.offsetY + dy, -450, 450);
          updateWatermarkNodeOffset(activeTarget.index, nextX, nextY);
          emitWatermarkOffset(activeTarget.index, activeTarget.slot, nextX, nextY);
        } else {
          const maxX = Math.max(450, Math.round(W * 0.85));
          const maxY = Math.max(320, Math.round(H * 0.85));
          setPoemOffset(clamp(curOffsetX + dx, -maxX, maxX), clamp(curOffsetY + dy, -maxY, maxY));
          measure();
          emitOffset();
        }
        kbd = true;
        syncClasses();
        e.preventDefault();
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        tx = clamp(tx + (e.key === "ArrowRight" ? 0.08 : -0.08), 0, 1);
        kbd = true;
        syncClasses();
        wake();
        e.preventDefault();
      } else if (e.key === "Enter" || e.key === " ") {
        setPinned(!pinned);
        e.preventDefault();
      }
    });
  }

  const ro = new ResizeObserver(measure);
  ro.observe(root);
  ro.observe(ambientBox);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (!destroyed) measure();
    });
  }

  const io = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? true;
    if (visible) measure();
  });
  io.observe(root);

  on(baseImg, "load", () => {
    if (destroyed) return;
    sampler.loadFromImage(baseImg);
    measure();
  });

  function setPhoto(url, altText = "") {
    baseImg.alt = altText;
    const targetSrc = url || placeholderPhoto();
    baseImg.src = targetSrc;
    prismImg.src = targetSrc;
    if (baseImg.complete && baseImg.naturalWidth > 0) {
      sampler.loadFromImage(baseImg);
      measure();
    }
  }

  function applyConfig(config) {
    const normalized = normalizeInkBloomConfig(config);
    applyPoemStyle(normalized.poemStyle);
    const nextPoemKey = JSON.stringify(normalized.poem);
    if (nextPoemKey !== lastPoemKey) {
      lastPoemKey = nextPoemKey;
      buildPoem(normalized.poem);
    }
    setWatermarks(normalized.watermarks);
    requestAnimationFrame(() => {
      if (!destroyed) measure();
    });
  }

  applyConfig(options.config);
  setPhoto(options.photo, options.alt);
  measure();
  syncClasses();

  return {
    applyConfig,
    setPhoto,
    setDraggable(value) {
      draggable = !embeddedInLink && !!value;
      if (!draggable) endDrag();
      root.classList.toggle("is-draggable", draggable);
    },
    setPinned,
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      unsubscribeDeviceEnv();
      ac.abort();
      ro.disconnect();
      io.disconnect();
    },
  };
}

export function InkBloomStage({
  src,
  alt = "",
  config,
  className = "",
  ariaLabel = "浮世墨迹显影交互画幅",
  draggable = false,
  pinned = false,
  embeddedInLink = false,
  entryCueLabel = "",
  loading = "eager",
  onOffsetChange,
  onWatermarkOffsetChange,
  onStateChange,
}) {
  const rootRef = useRef(null);
  const controllerRef = useRef(null);
  const onOffsetRef = useRef(onOffsetChange);
  const onWatermarkOffsetRef = useRef(onWatermarkOffsetChange);
  const onStateRef = useRef(onStateChange);
  onOffsetRef.current = onOffsetChange;
  onWatermarkOffsetRef.current = onWatermarkOffsetChange;
  onStateRef.current = onStateChange;

  const normalizedConfig = useMemo(() => normalizeInkBloomConfig(config), [config]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const controller = createInkBloomController(root, {
      photo: src,
      alt,
      config: normalizedConfig,
      draggable,
      pinned,
      embeddedInLink,
      onOffsetChange: (detail) => onOffsetRef.current?.(detail),
      onWatermarkOffsetChange: (detail) => onWatermarkOffsetRef.current?.(detail),
      onStateChange: (detail) => onStateRef.current?.(detail),
    });
    controllerRef.current = controller;
    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, [embeddedInLink]);

  useEffect(() => {
    controllerRef.current?.setPhoto(src, alt);
  }, [src, alt]);

  useEffect(() => {
    controllerRef.current?.applyConfig(normalizedConfig);
  }, [normalizedConfig]);

  useEffect(() => {
    controllerRef.current?.setDraggable(draggable);
  }, [draggable]);

  useEffect(() => {
    controllerRef.current?.setPinned(pinned);
  }, [pinned]);

  return (
    <div
      ref={rootRef}
      className={`ukiyo-ink-bloom${embeddedInLink ? " is-link-stage" : ""}${className ? ` ${className}` : ""}`}
      role={embeddedInLink ? undefined : "region"}
      aria-label={embeddedInLink ? undefined : ariaLabel}
    >
      <img
        className="ukiyo-photo-base"
        src={src || placeholderPhoto()}
        alt={alt}
        draggable={false}
        loading={loading}
        onError={(event) => {
          event.currentTarget.src = placeholderPhoto();
        }}
      />
      <div className="ukiyo-lyric-layer is-ambient is-vertical pos-top-right" role="img" />
      <div className="ukiyo-watermark-plane is-ambient" aria-hidden="true" />

      <div className="ukiyo-prism-band">
        <img
          className="ukiyo-prism-photo"
          src={src || placeholderPhoto()}
          alt=""
          draggable={false}
          loading={loading}
          aria-hidden="true"
          onError={(event) => {
            event.currentTarget.src = placeholderPhoto();
          }}
        />
        <div className="ukiyo-lyric-layer is-refracted is-vertical pos-top-right" aria-hidden="true" />
        <div className="ukiyo-watermark-plane is-refracted" aria-hidden="true" />
      </div>

      <svg className="ukiyo-prism-rim" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polygon className="rim-glass" points="" />
        <line className="rim-l" x1="0" y1="0" x2="0" y2="0" />
        <line className="rim-r" x1="0" y1="0" x2="0" y2="0" />
      </svg>

      {embeddedInLink && entryCueLabel && (
        <span className="ukiyo-ink-cue" aria-hidden="true">
          <span>{entryCueLabel}</span>
          <ArrowDownRight size={15} weight="thin" />
        </span>
      )}
    </div>
  );
}
