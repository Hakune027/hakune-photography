import { useEffect, useRef } from "react";
import {
  GLASS_TEXT_LIGHT_PEAK_ALPHA,
  GLASS_TEXT_LIGHT_RADIUS,
  GLASS_TEXT_TRAIL_MAX_POINTS,
  GLASS_TEXT_TRAIL_PEAK_ALPHA,
  GLASS_TEXT_TRAIL_SPACING_PX,
  GLASS_TEXT_TRAIL_TTL_MS,
  buildActiveLightField,
  buildLightMaskImage,
  computeClipInset,
  computeLightsBoundingBox,
  interpolateTrailSteps,
  rectIntersectsBounds,
} from "../utils/glass-text-glow-math.js";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const SKIP_ANCESTOR_SELECTOR = [
  "[hidden]",
  '[aria-hidden="true"]',
  ".visually-hidden",
  ".is-disabled",
  "button:disabled",
  "script",
  "style",
  "noscript",
  "svg",
  "canvas",
  "textarea",
  "input",
  "select",
  "option",
  ".page-transition-wipe",
  ".music-entry-transition",
  ".glass-text-light-stage",
].join(", ");

const TYPOGRAPHY_PROPS = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontVariant",
  "fontStretch",
  "fontKerning",
  "fontFeatureSettings",
  "fontOpticalSizing",
  "fontVariationSettings",
  "letterSpacing",
  "wordSpacing",
  "textTransform",
  "direction",
  "writingMode",
  "textOrientation",
  "textRendering",
];

const NON_LAYOUT_TRANSITIONS = new Set([
  "color",
  "background-color",
  "border-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "outline-color",
  "box-shadow",
  "text-shadow",
  "fill",
  "stroke",
  "filter",
  "backdrop-filter",
  "-webkit-backdrop-filter",
]);

function isSurrogateLead(text, index) {
  const code = text.charCodeAt(index);
  return code >= 0xd800 && code <= 0xdbff && index + 1 < text.length;
}

function isWhitespaceCode(code) {
  if (code <= 127) return code === 32 || (code >= 9 && code <= 13);
  return (
    code === 160
    || code === 0x3000
    || (code >= 0x2000 && code <= 0x200a)
    || code === 0x1680
    || code === 0x2028
    || code === 0x2029
    || code === 0x202f
    || code === 0x205f
    || code === 0xfeff
  );
}

function isVerticalWritingMode(writingMode) {
  return typeof writingMode === "string" && writingMode.startsWith("vertical");
}

function isSameVisualLine(a, b, vertical) {
  if (vertical) {
    const ref = Math.max(a.width, b.width, 4);
    return Math.abs(a.left - b.left) < ref * 0.48;
  }
  const ref = Math.max(a.height, b.height, 4);
  return Math.abs(a.top - b.top) < ref * 0.48;
}

function getVisibleStyle(el) {
  if (!el || !el.isConnected) return null;
  if (typeof el.checkVisibility === "function") {
    if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return null;
  }
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return null;
  return style;
}

function resolveOverflowClipRect(el, stopRoot, clipCache, extraTopLimit) {
  const cacheKey = extraTopLimit > 0 ? `${extraTopLimit}` : "0";
  let map = clipCache.get(el);
  if (map && map.has(cacheKey)) return map.get(cacheKey);

  let hasClip = false;
  let left = -48;
  let top = extraTopLimit > 0 ? extraTopLimit : -48;
  let right = window.innerWidth + 48;
  let bottom = window.innerHeight + 48;

  if (extraTopLimit > 0) hasClip = true;

  let current = el;
  while (current && current !== stopRoot && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    const clipsX =
      style.overflowX === "hidden"
      || style.overflowX === "clip"
      || style.overflowX === "auto"
      || style.overflowX === "scroll";
    const clipsY =
      style.overflowY === "hidden"
      || style.overflowY === "clip"
      || style.overflowY === "auto"
      || style.overflowY === "scroll";
    if (clipsX || clipsY) {
      hasClip = true;
      const box = current.getBoundingClientRect();
      if (clipsX) {
        if (box.left > left) left = box.left;
        if (box.right < right) right = box.right;
      }
      if (clipsY) {
        if (box.top > top) top = box.top;
        if (box.bottom < bottom) bottom = box.bottom;
      }
    }
    current = current.parentElement;
  }

  const result = !hasClip
    ? null
    : right > left && bottom > top
      ? { left, top, right, bottom }
      : { left: 0, top: 0, right: 0, bottom: 0 };

  if (!map) {
    map = new Map();
    clipCache.set(el, map);
  }
  map.set(cacheKey, result);
  return result;
}

function collectTextNodes(root) {
  if (!root) return [];
  const doc = root.ownerDocument || document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let current = walker.nextNode();
  while (current) {
    const value = current.nodeValue;
    if (value && value.trim().length > 0) {
      const parent = current.parentElement;
      if (parent && !parent.closest(SKIP_ANCESTOR_SELECTOR)) {
        nodes.push(current);
      }
    }
    current = walker.nextNode();
  }
  return nodes;
}

function measureNonEmptyClientRects(range) {
  const raw = range.getClientRects();
  const rects = [];
  for (let i = 0; i < raw.length; i += 1) {
    const r = raw[i];
    if (r.width > 0 && r.height > 0) rects.push(r);
  }
  return rects;
}

function unionRects(rects) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < rects.length; i += 1) {
    const r = rects[i];
    if (r.left < left) left = r.left;
    if (r.top < top) top = r.top;
    if (r.right > right) right = r.right;
    if (r.bottom > bottom) bottom = r.bottom;
  }
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

function extractVisualLines(textNode, measureRange, vertical) {
  const text = textNode.nodeValue || "";
  let firstNonWs = -1;
  let lastNonWs = -1;
  for (let i = 0; i < text.length; i += 1) {
    if (!isWhitespaceCode(text.charCodeAt(i))) {
      if (firstNonWs === -1) firstNonWs = i;
      lastNonWs = i;
    }
  }
  if (firstNonWs === -1) return [];

  const fullEnd = isSurrogateLead(text, lastNonWs) ? lastNonWs + 2 : lastNonWs + 1;
  measureRange.setStart(textNode, firstNonWs);
  measureRange.setEnd(textNode, fullEnd);
  const rects = measureNonEmptyClientRects(measureRange);
  if (rects.length === 0) return [];

  let singleLine = true;
  const anchor = rects[0];
  for (let i = 1; i < rects.length; i += 1) {
    if (!isSameVisualLine(anchor, rects[i], vertical)) {
      singleLine = false;
      break;
    }
  }

  if (singleLine) {
    return [{
      start: firstNonWs,
      end: fullEnd,
      text: text.slice(firstNonWs, fullEnd),
      rect: unionRects(rects),
    }];
  }

  const chars = [];
  let idx = firstNonWs;
  while (idx < fullEnd) {
    const step = isSurrogateLead(text, idx) ? 2 : 1;
    if (step === 2 || !isWhitespaceCode(text.charCodeAt(idx))) {
      chars.push({ start: idx, end: idx + step });
    }
    idx += step;
  }

  const lines = [];
  let pos = 0;
  while (pos < chars.length) {
    const firstChar = chars[pos];
    measureRange.setStart(textNode, firstChar.start);
    measureRange.setEnd(textNode, firstChar.end);
    const firstCharRects = measureNonEmptyClientRects(measureRange);
    if (firstCharRects.length === 0) {
      pos += 1;
      continue;
    }
    const lineAnchor = firstCharRects[0];

    let lo = pos;
    let hi = chars.length - 1;
    let best = pos;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const probe = chars[mid];
      measureRange.setStart(textNode, probe.start);
      measureRange.setEnd(textNode, probe.end);
      const probeRects = measureNonEmptyClientRects(measureRange);
      if (probeRects.length > 0 && isSameVisualLine(lineAnchor, probeRects[0], vertical)) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    const lineStart = chars[pos].start;
    const lineEnd = chars[best].end;
    measureRange.setStart(textNode, lineStart);
    measureRange.setEnd(textNode, lineEnd);
    const lineRects = measureNonEmptyClientRects(measureRange);
    if (lineRects.length > 0) {
      lines.push({
        start: lineStart,
        end: lineEnd,
        text: text.slice(lineStart, lineEnd),
        rect: unionRects(lineRects),
      });
    }
    pos = best + 1;
  }

  return lines;
}

function applyMirrorTypographySnapshot(span, typography, preserveWs, isEllipsis, ellipsisMaxWidth) {
  const { style } = span;
  for (let i = 0; i < TYPOGRAPHY_PROPS.length; i += 1) {
    style[TYPOGRAPHY_PROPS[i]] = typography[i];
  }
  style.whiteSpace = preserveWs ? "pre" : "nowrap";
  style.lineHeight = "normal";
  if (isEllipsis && ellipsisMaxWidth) {
    style.maxWidth = ellipsisMaxWidth;
    style.overflow = "hidden";
    style.textOverflow = "ellipsis";
  } else {
    style.maxWidth = "";
    style.overflow = "";
    style.textOverflow = "";
  }
}

export function GlassTextGlow({ enabled = false, routeKey = "" }) {
  const contentStageRef = useRef(null);
  const chromeStageRef = useRef(null);

  useEffect(() => {
    const contentStage = contentStageRef.current;
    const chromeStage = chromeStageRef.current;
    if (!enabled || !contentStage || !chromeStage) return undefined;

    const reducedMotionMedia = window.matchMedia?.(REDUCED_MOTION_QUERY);
    let reducedMotion = Boolean(reducedMotionMedia?.matches);

    const measureRange = document.createRange();
    const mirrorRange = document.createRange();

    let layoutEpoch = 0;
    let nodesDirty = true;
    let parentRectCache = new WeakMap();
    let nodeRectCache = new WeakMap();
    let clipCache = new WeakMap();
    let cachedArchiveControls = undefined;
    let cachedArchiveStickyBottom = 0;
    let cachedBuckets = [];
    let observedShadowRoot = null;
    let shadowObserver = null;
    let shellEl = document.querySelector('.site-shell[data-glass-theme="true"]');

    const activeMirrors = new Map();
    const seen = new Set();
    const pendingCreates = [];
    const pendingSyncs = [];
    const pendingCalibrations = [];
    const contentMaskState = { visible: false, mask: "none" };
    const chromeMaskState = { visible: false, mask: "none" };

    const targetPointer = { active: false, x: 0, y: 0 };
    const smoothLight = { x: 0, y: 0, initialized: false };
    let presence = 0;
    let trailPoints = [];
    let lastTrailPoint = null;
    let rafId = null;
    let lastTickTime = 0;

    const setStageMask = (stage, state, visible, maskImage) => {
      const nextMask = visible ? maskImage : "none";
      if (state.visible !== visible) {
        stage.style.opacity = visible ? "1" : "0";
        state.visible = visible;
      }
      if (state.mask !== nextMask) {
        stage.style.webkitMaskImage = nextMask;
        stage.style.maskImage = nextMask;
        state.mask = nextMask;
      }
    };

    const clearStageMasks = () => {
      setStageMask(contentStage, contentMaskState, false, "none");
      setStageMask(chromeStage, chromeMaskState, false, "none");
    };

    const removeMirrorRecord = (textNode, record) => {
      for (let i = 0; i < record.fragments.length; i += 1) {
        record.fragments[i].span.remove();
      }
      activeMirrors.delete(textNode);
    };

    const clearAllMirrors = () => {
      for (const [node, record] of activeMirrors) {
        removeMirrorRecord(node, record);
      }
      clearStageMasks();
    };

    const invalidateLayout = () => {
      layoutEpoch += 1;
      parentRectCache = new WeakMap();
      nodeRectCache = new WeakMap();
      clipCache = new WeakMap();
      cachedArchiveControls = undefined;
    };

    const detachShadowListeners = () => {
      if (shadowObserver) {
        shadowObserver.disconnect();
        shadowObserver = null;
      }
      if (observedShadowRoot) {
        observedShadowRoot.removeEventListener("scroll", handleLayoutChange, true);
        observedShadowRoot = null;
      }
    };

    const attachShadowListeners = (shadowRoot) => {
      if (observedShadowRoot === shadowRoot) return;
      detachShadowListeners();
      if (!shadowRoot) return;
      observedShadowRoot = shadowRoot;
      observedShadowRoot.addEventListener("scroll", handleLayoutChange, { capture: true, passive: true });
      shadowObserver = new MutationObserver(() => {
        nodesDirty = true;
        invalidateLayout();
        if (targetPointer.active || presence > 0.01 || trailPoints.length > 0) ensureLoop();
      });
      shadowObserver.observe(shadowRoot, { childList: true, subtree: true, characterData: true });
    };

    const resolveActiveBuckets = () => {
      if (!shellEl || !shellEl.isConnected || shellEl.dataset.glassTheme !== "true") {
        shellEl = document.querySelector('.site-shell[data-glass-theme="true"]');
      }
      if (!shellEl) return [];

      const lightbox = shellEl.querySelector(".lightbox");
      if (lightbox) {
        return [{ root: lightbox, stage: chromeStage, isChrome: true }];
      }

      const nav = shellEl.querySelector(".archive-nav");
      const collectionsPanel = shellEl.querySelector(".archive-nav__collections-panel.is-open");
      const musicHost = shellEl.querySelector(".music-box-host:not([hidden])");
      if (musicHost?.shadowRoot) {
        attachShadowListeners(musicHost.shadowRoot);
        const result = [];
        if (nav) result.push({ root: nav, stage: chromeStage, isChrome: true });
        if (collectionsPanel) result.push({ root: collectionsPanel, stage: chromeStage, isChrome: true });
        result.push({ root: musicHost.shadowRoot, stage: contentStage, isChrome: false });
        return result;
      }

      const pageLayer = shellEl.querySelector(".page-transition-layer");
      const result = [];
      if (nav) result.push({ root: nav, stage: chromeStage, isChrome: true });
      if (collectionsPanel) result.push({ root: collectionsPanel, stage: chromeStage, isChrome: true });
      if (pageLayer) result.push({ root: pageLayer, stage: contentStage, isChrome: false });
      return result;
    };

    const ensureTextNodeIndex = () => {
      const nextSpecs = resolveActiveBuckets();
      const changed =
        nextSpecs.length !== cachedBuckets.length
        || nextSpecs.some((spec, idx) => spec.root !== cachedBuckets[idx].root || spec.stage !== cachedBuckets[idx].stage);

      if (!nodesDirty && !changed) return;

      cachedBuckets = nextSpecs.map((spec) => ({
        ...spec,
        nodes: collectTextNodes(spec.root),
      }));
      nodesDirty = false;
    };

    const getParentRect = (parent) => {
      let rect = parentRectCache.get(parent);
      if (rect === undefined) {
        rect = parent.getBoundingClientRect();
        parentRectCache.set(parent, rect);
      }
      return rect;
    };

    const renderLightField = (lights) => {
      const bounds = computeLightsBoundingBox(lights);
      if (!bounds) {
        clearAllMirrors();
        return;
      }

      ensureTextNodeIndex();

      if (cachedArchiveControls === undefined || (cachedArchiveControls && !cachedArchiveControls.isConnected)) {
        cachedArchiveControls = document.querySelector(".archive-controls");
        const archiveControlsRect = cachedArchiveControls ? cachedArchiveControls.getBoundingClientRect() : null;
        cachedArchiveStickyBottom =
          archiveControlsRect && archiveControlsRect.height > 0 && archiveControlsRect.top <= 90
            ? archiveControlsRect.bottom
            : 0;
      }
      const archiveControls = cachedArchiveControls;
      const archiveStickyBottom = cachedArchiveStickyBottom;

      seen.clear();
      pendingCreates.length = 0;
      pendingSyncs.length = 0;
      pendingCalibrations.length = 0;
      let contentHasMirrors = false;
      let chromeHasMirrors = false;

      // Phase 1 (Pure Reads): gather visibility, bounds, computed styles, and line boxes without DOM writes.
      for (let b = 0; b < cachedBuckets.length; b += 1) {
        const { root, stage, isChrome, nodes } = cachedBuckets[b];
        for (let n = 0; n < nodes.length; n += 1) {
          const textNode = nodes[n];
          if (!textNode.isConnected) {
            nodesDirty = true;
            continue;
          }
          const parent = textNode.parentElement;
          if (!parent) continue;

          const parentRect = getParentRect(parent);
          if (!rectIntersectsBounds(parentRect, bounds)) continue;

          const style = getVisibleStyle(parent);
          if (!style) continue;
          const parsedOpacity = Number.parseFloat(style.opacity);
          const opacity = Number.isFinite(parsedOpacity) ? parsedOpacity : 1;
          if (opacity <= 0.02) continue;

          const inArchiveControls = archiveControls && archiveControls.contains(parent);
          const extraTop = !isChrome && !inArchiveControls ? archiveStickyBottom : 0;
          const clipRect = resolveOverflowClipRect(parent, root, clipCache, extraTop);
          if (clipRect && computeClipInset(parentRect, clipRect) === "hidden") continue;

          let nodeRect = nodeRectCache.get(textNode);
          if (nodeRect === undefined) {
            measureRange.selectNodeContents(textNode);
            nodeRect = measureRange.getBoundingClientRect();
            nodeRectCache.set(textNode, nodeRect);
          }
          if (!rectIntersectsBounds(nodeRect, bounds)) continue;

          const targetStage = inArchiveControls ? chromeStage : stage;
          const record = activeMirrors.get(textNode);
          const currentText = textNode.nodeValue || "";
          const needsReplace = Boolean(
            record
            && (record.stage !== targetStage || record.text !== currentText || record.epoch !== layoutEpoch),
          );

          if (!record || needsReplace) {
            const vertical = isVerticalWritingMode(style.writingMode);
            const lines = extractVisualLines(textNode, measureRange, vertical);
            if (lines.length === 0) continue;

            const isEllipsis = style.textOverflow === "ellipsis" && lines.length === 1;
            const typography = new Array(TYPOGRAPHY_PROPS.length);
            for (let t = 0; t < TYPOGRAPHY_PROPS.length; t += 1) {
              typography[t] = style[TYPOGRAPHY_PROPS[t]];
            }
            const preserveWs =
              style.whiteSpace === "pre"
              || style.whiteSpace === "pre-wrap"
              || style.whiteSpace === "break-spaces";
            let ellipsisMaxWidth = "";
            if (isEllipsis && parentRect) {
              const padL = Number.parseFloat(style.paddingLeft) || 0;
              const padR = Number.parseFloat(style.paddingRight) || 0;
              const borL = Number.parseFloat(style.borderLeftWidth) || 0;
              const borR = Number.parseFloat(style.borderRightWidth) || 0;
              ellipsisMaxWidth = `${Math.max(0, parentRect.width - padL - padR - borL - borR)}px`;
            }

            pendingCreates.push({
              textNode,
              oldRecord: needsReplace ? record : null,
              targetStage,
              currentText,
              lines,
              typography,
              preserveWs,
              isEllipsis,
              ellipsisMaxWidth,
              fontSize: style.fontSize,
              letterSpacing: style.letterSpacing,
              clipRect,
              opacity,
            });
          } else {
            const styleChanged =
              style.letterSpacing !== record.letterSpacing
              || style.fontSize !== record.fontSize;
            const liveRects = new Array(record.fragments.length);
            for (let i = 0; i < record.fragments.length; i += 1) {
              const fragment = record.fragments[i];
              measureRange.setStart(textNode, fragment.start);
              measureRange.setEnd(textNode, fragment.end);
              const rects = measureNonEmptyClientRects(measureRange);
              liveRects[i] = rects.length > 0 ? unionRects(rects) : null;
            }
            pendingSyncs.push({
              record,
              liveRects,
              styleChanged,
              letterSpacing: style.letterSpacing,
              fontSize: style.fontSize,
              clipRect,
              opacity,
            });
          }

          seen.add(textNode);
          if (targetStage === chromeStage) chromeHasMirrors = true;
          else contentHasMirrors = true;
        }
      }

      // Phase 2 (Pure Writes): remove stale mirrors, sync existing spans, and insert new spans.
      for (const [node, record] of activeMirrors) {
        if (!seen.has(node)) {
          removeMirrorRecord(node, record);
        }
      }

      for (let s = 0; s < pendingSyncs.length; s += 1) {
        const { record, liveRects, styleChanged, letterSpacing, fontSize, clipRect, opacity } = pendingSyncs[s];
        const effectiveOpacity = opacity < 0.55 ? opacity : 1;
        const opacityStr = effectiveOpacity < 0.99 ? String(effectiveOpacity) : "";

        for (let i = 0; i < record.fragments.length; i += 1) {
          const fragment = record.fragments[i];
          const liveRect = liveRects[i];
          if (!liveRect) {
            if (!fragment.lastHidden) {
              fragment.span.style.visibility = "hidden";
              fragment.lastHidden = true;
            }
            continue;
          }

          if (styleChanged) {
            fragment.span.style.letterSpacing = letterSpacing;
            fragment.span.style.fontSize = fontSize;
            fragment.span.style.left = `${liveRect.left}px`;
            fragment.span.style.top = `${liveRect.top}px`;
            pendingCalibrations.push({ fragment, targetRect: liveRect });
          } else {
            const nextLeft = liveRect.left + fragment.calX;
            const nextTop = liveRect.top + fragment.calY;
            if (
              Math.abs(nextLeft - fragment.lastLeft) > 0.1
              || Math.abs(nextTop - fragment.lastTop) > 0.1
            ) {
              fragment.span.style.left = `${nextLeft}px`;
              fragment.span.style.top = `${nextTop}px`;
              fragment.lastLeft = nextLeft;
              fragment.lastTop = nextTop;
            }
          }

          const clipValue = clipRect ? computeClipInset(liveRect, clipRect) : null;
          if (clipValue === "hidden") {
            if (!fragment.lastHidden) {
              fragment.span.style.visibility = "hidden";
              fragment.lastHidden = true;
            }
          } else {
            if (fragment.lastHidden) {
              fragment.span.style.visibility = "";
              fragment.lastHidden = false;
            }
            const normalizedClip = clipValue || "";
            if (normalizedClip !== fragment.lastClip) {
              fragment.span.style.clipPath = normalizedClip;
              fragment.lastClip = normalizedClip;
            }
          }

          if (fragment.lastOpacity !== opacityStr) {
            fragment.span.style.opacity = opacityStr;
            fragment.lastOpacity = opacityStr;
          }
        }

        if (styleChanged) {
          record.letterSpacing = letterSpacing;
          record.fontSize = fontSize;
        }
      }

      for (let c = 0; c < pendingCreates.length; c += 1) {
        const item = pendingCreates[c];
        if (item.oldRecord) removeMirrorRecord(item.textNode, item.oldRecord);
        const {
          textNode, targetStage, currentText, lines, typography, preserveWs,
          isEllipsis, ellipsisMaxWidth, fontSize, letterSpacing, clipRect, opacity,
        } = item;
        const effectiveOpacity = opacity < 0.55 ? opacity : 1;
        const opacityStr = effectiveOpacity < 0.99 ? String(effectiveOpacity) : "";
        const fragments = new Array(lines.length);
        const docFrag = lines.length > 1 ? document.createDocumentFragment() : null;

        for (let i = 0; i < lines.length; i += 1) {
          const line = lines[i];
          const span = document.createElement("span");
          span.className = "glass-text-light-glyph";
          span.textContent = line.text;
          applyMirrorTypographySnapshot(span, typography, preserveWs, isEllipsis, ellipsisMaxWidth);
          span.style.left = `${line.rect.left}px`;
          span.style.top = `${line.rect.top}px`;

          const clipValue = clipRect ? computeClipInset(line.rect, clipRect) : null;
          let lastHidden = false;
          let lastClip = "";
          if (clipValue === "hidden") {
            span.style.visibility = "hidden";
            lastHidden = true;
          } else if (clipValue) {
            span.style.clipPath = clipValue;
            lastClip = clipValue;
          }
          if (opacityStr) span.style.opacity = opacityStr;

          if (docFrag) docFrag.appendChild(span);
          else targetStage.appendChild(span);

          const fragment = {
            start: line.start,
            end: line.end,
            span,
            calX: 0,
            calY: 0,
            lastLeft: line.rect.left,
            lastTop: line.rect.top,
            lastClip,
            lastHidden,
            lastOpacity: opacityStr,
          };
          fragments[i] = fragment;
          pendingCalibrations.push({ fragment, targetRect: line.rect });
        }
        if (docFrag) targetStage.appendChild(docFrag);

        activeMirrors.set(textNode, {
          stage: targetStage,
          text: currentText,
          epoch: layoutEpoch,
          fontSize,
          letterSpacing,
          fragments,
        });
      }

      // Phase 3 (Batched Calibration): single read pass then single write pass for newly mounted/resized spans.
      if (pendingCalibrations.length > 0) {
        const measuredCal = new Array(pendingCalibrations.length);
        for (let i = 0; i < pendingCalibrations.length; i += 1) {
          const { fragment } = pendingCalibrations[i];
          const firstChild = fragment.span.firstChild;
          if (firstChild) {
            mirrorRange.selectNodeContents(firstChild);
            const mirrorRects = measureNonEmptyClientRects(mirrorRange);
            measuredCal[i] = mirrorRects.length > 0 ? unionRects(mirrorRects) : null;
          } else {
            measuredCal[i] = null;
          }
        }
        for (let i = 0; i < pendingCalibrations.length; i += 1) {
          const { fragment, targetRect } = pendingCalibrations[i];
          const mirrorRect = measuredCal[i];
          if (mirrorRect) {
            fragment.calX = targetRect.left - mirrorRect.left;
            fragment.calY = targetRect.top - mirrorRect.top;
            const finalLeft = targetRect.left + fragment.calX;
            const finalTop = targetRect.top + fragment.calY;
            fragment.span.style.left = `${finalLeft}px`;
            fragment.span.style.top = `${finalTop}px`;
            fragment.lastLeft = finalLeft;
            fragment.lastTop = finalTop;
          } else {
            fragment.calX = 0;
            fragment.calY = 0;
            fragment.lastLeft = targetRect.left;
            fragment.lastTop = targetRect.top;
          }
        }
      }

      const maskImage = (contentHasMirrors || chromeHasMirrors) ? buildLightMaskImage(lights) : "none";
      setStageMask(contentStage, contentMaskState, contentHasMirrors, maskImage);
      setStageMask(chromeStage, chromeMaskState, chromeHasMirrors, maskImage);
    };

    const tick = (now) => {
      rafId = null;
      const dtMs = lastTickTime > 0 ? Math.min(64, Math.max(0, now - lastTickTime)) : 16;
      lastTickTime = now;

      if (reducedMotion) {
        smoothLight.x = targetPointer.x;
        smoothLight.y = targetPointer.y;
        smoothLight.initialized = targetPointer.active;
        presence = targetPointer.active ? 1 : 0;
        trailPoints = [];
      } else {
        if (targetPointer.active) {
          if (!smoothLight.initialized) {
            smoothLight.x = targetPointer.x;
            smoothLight.y = targetPointer.y;
            smoothLight.initialized = true;
          } else {
            const ease = 1 - Math.exp(-dtMs / 32);
            smoothLight.x += (targetPointer.x - smoothLight.x) * ease;
            smoothLight.y += (targetPointer.y - smoothLight.y) * ease;
          }
          presence = Math.min(1, presence + dtMs / 150);
        } else {
          presence = Math.max(0, presence - dtMs / 420);
        }

        if (trailPoints.length > 0) {
          let write = 0;
          for (let i = 0; i < trailPoints.length; i += 1) {
            if (now - trailPoints[i].bornAt < GLASS_TEXT_TRAIL_TTL_MS) {
              trailPoints[write] = trailPoints[i];
              write += 1;
            }
          }
          trailPoints.length = write;
        }
      }

      const lights = buildActiveLightField(
        smoothLight.initialized ? smoothLight : null,
        presence,
        trailPoints,
        now,
        {
          radius: GLASS_TEXT_LIGHT_RADIUS,
          peakAlpha: GLASS_TEXT_LIGHT_PEAK_ALPHA,
          ttlMs: GLASS_TEXT_TRAIL_TTL_MS,
        },
      );

      if (lights.length === 0) {
        clearAllMirrors();
        lastTickTime = 0;
        return;
      }

      renderLightField(lights);

      const lightLag = targetPointer.active
        ? Math.hypot(targetPointer.x - smoothLight.x, targetPointer.y - smoothLight.y)
        : 0;

      const keepAnimating =
        trailPoints.length > 0
        || lightLag > 0.35
        || (targetPointer.active && presence < 0.999)
        || (!targetPointer.active && presence > 0.008);

      if (keepAnimating) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        lastTickTime = 0;
      }
    };

    const ensureLoop = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handlePointerMove = (event) => {
      if (event.pointerType === "touch") return;
      const x = event.clientX;
      const y = event.clientY;
      const now = performance.now();

      if (!reducedMotion && targetPointer.active) {
        const steps = interpolateTrailSteps(lastTrailPoint, x, y, GLASS_TEXT_TRAIL_SPACING_PX, 4);
        if (steps.length > 0) {
          for (let i = 0; i < steps.length; i += 1) {
            trailPoints.push({
              x: steps[i].x,
              y: steps[i].y,
              bornAt: now,
              radius: GLASS_TEXT_LIGHT_RADIUS,
              peakAlpha: GLASS_TEXT_TRAIL_PEAK_ALPHA,
            });
          }
          if (trailPoints.length > GLASS_TEXT_TRAIL_MAX_POINTS) {
            trailPoints.splice(0, trailPoints.length - GLASS_TEXT_TRAIL_MAX_POINTS);
          }
          if (!lastTrailPoint) lastTrailPoint = { x, y };
          else {
            lastTrailPoint.x = x;
            lastTrailPoint.y = y;
          }
        }
      } else if (!lastTrailPoint) {
        lastTrailPoint = { x, y };
      }

      targetPointer.x = x;
      targetPointer.y = y;
      targetPointer.active = true;
      ensureLoop();
    };

    const handlePointerExit = () => {
      targetPointer.active = false;
      lastTrailPoint = null;
      ensureLoop();
    };

    const handleMouseOut = (event) => {
      if (!event.relatedTarget && !event.toElement) {
        handlePointerExit();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        targetPointer.active = false;
        presence = 0;
        trailPoints = [];
        lastTrailPoint = null;
        clearAllMirrors();
      }
    };

    function handleLayoutChange() {
      invalidateLayout();
      if (targetPointer.active || presence > 0.008 || trailPoints.length > 0) {
        ensureLoop();
      }
    }

    const handleTransitionEnd = (event) => {
      if (event.propertyName && NON_LAYOUT_TRANSITIONS.has(event.propertyName)) return;
      handleLayoutChange();
    };

    const handleReducedMotionChange = (event) => {
      reducedMotion = Boolean(event.matches);
      if (reducedMotion) trailPoints.length = 0;
    };

    const shell = shellEl || document.body;
    const domObserver = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i += 1) {
        const target = mutations[i].target;
        if (
          target === contentStage
          || target === chromeStage
          || contentStage.contains(target)
          || chromeStage.contains(target)
        ) {
          continue;
        }
        nodesDirty = true;
        invalidateLayout();
        if (targetPointer.active || presence > 0.008 || trailPoints.length > 0) {
          ensureLoop();
        }
        return;
      }
    });
    if (shell) {
      domObserver.observe(shell, { childList: true, subtree: true, characterData: true });
    }

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("blur", handlePointerExit);
    document.addEventListener("mouseout", handleMouseOut);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("scroll", handleLayoutChange, { capture: true, passive: true });
    window.addEventListener("resize", handleLayoutChange, { passive: true });
    document.addEventListener("toggle", handleLayoutChange, { capture: true, passive: true });
    document.addEventListener("transitionend", handleTransitionEnd, { capture: true, passive: true });
    document.addEventListener("animationend", handleLayoutChange, { capture: true, passive: true });
    reducedMotionMedia?.addEventListener?.("change", handleReducedMotionChange);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      domObserver.disconnect();
      detachShadowListeners();
      clearAllMirrors();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("blur", handlePointerExit);
      document.removeEventListener("mouseout", handleMouseOut);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("scroll", handleLayoutChange, true);
      window.removeEventListener("resize", handleLayoutChange);
      document.removeEventListener("toggle", handleLayoutChange, true);
      document.removeEventListener("transitionend", handleTransitionEnd, true);
      document.removeEventListener("animationend", handleLayoutChange, true);
      reducedMotionMedia?.removeEventListener?.("change", handleReducedMotionChange);
    };
  }, [enabled, routeKey]);

  if (!enabled) return null;

  return (
    <>
      <div
        ref={contentStageRef}
        className="glass-text-light-stage glass-text-light-stage--content"
        aria-hidden="true"
      />
      <div
        ref={chromeStageRef}
        className="glass-text-light-stage glass-text-light-stage--chrome"
        aria-hidden="true"
      />
    </>
  );
}
