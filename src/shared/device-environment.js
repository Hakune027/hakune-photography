/**
 * Orthogonal device form-factor (phone / tablet / desktop) and input capability
 * (touch vs. fine hover pointer) detection.
 *
 * Keeping layout form-factor separate from pointer/hover capability ensures
 * tablets (wide screen + touch primary) keep appropriate stage proportions
 * while switching hover-only interactions to touch-friendly equivalents.
 */

export const PHONE_MAX_WIDTH = 768;
export const COMPACT_SHORT_SIDE_MAX = 480;
export const TABLET_MAX_WIDTH = 1366;

const FINE_HOVER_QUERY = "(hover: hover) and (pointer: fine)";
const NO_HOVER_QUERY = "(hover: none)";
const COARSE_POINTER_QUERY = "(pointer: coarse)";
const ANY_FINE_HOVER_QUERY = "(any-hover: hover) and (any-pointer: fine)";
const ANY_COARSE_POINTER_QUERY = "(any-pointer: coarse)";

const TOUCH_MOUSE_GUARD_MS = 600;

function readMediaMatch(matchMediaFn, query) {
  if (typeof matchMediaFn !== "function") return false;
  try {
    return Boolean(matchMediaFn(query)?.matches);
  } catch {
    return false;
  }
}

function isTabletUserAgent(userAgent = "", maxTouchPoints = 0) {
  if (!userAgent) return false;
  if (/iPad|Tablet|PlayBook|Silk/i.test(userAgent)) return true;
  // iPadOS 13+ Safari reports a Macintosh user agent while exposing multi-touch.
  if (/Macintosh/i.test(userAgent) && maxTouchPoints > 1) return true;
  // Android tablets omit "Mobile" from their UA string.
  if (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)) return true;
  return false;
}

function isPhoneUserAgent(userAgent = "") {
  if (!userAgent) return false;
  if (/iPhone|iPod|Windows Phone/i.test(userAgent)) return true;
  if (/Android/i.test(userAgent) && /Mobile/i.test(userAgent)) return true;
  return false;
}

/**
 * Pure snapshot resolver for unit testing and runtime evaluation.
 */
export function resolveDeviceEnvironment(signals = {}) {
  const viewportWidth = Math.max(0, Number(signals.viewportWidth) || 0);
  const viewportHeight = Math.max(0, Number(signals.viewportHeight) || 0);
  const shortSide = viewportWidth > 0 && viewportHeight > 0
    ? Math.min(viewportWidth, viewportHeight)
    : viewportWidth;

  const maxTouchPoints = Math.max(0, Number(signals.maxTouchPoints) || 0);
  const hasOntouchstart = Boolean(signals.hasOntouchstart);
  const primaryFineHover = Boolean(signals.primaryFineHover);
  const primaryNoHover = Boolean(signals.primaryNoHover);
  const primaryCoarse = Boolean(signals.primaryCoarse);
  const anyFineHover = Boolean(signals.anyFineHover);
  const anyCoarse = Boolean(signals.anyCoarse);
  const userAgent = String(signals.userAgent || "");
  const lastPointerType = signals.lastPointerType === "touch" || signals.lastPointerType === "mouse" || signals.lastPointerType === "pen"
    ? signals.lastPointerType
    : null;

  const hasTouch = maxTouchPoints > 0 || hasOntouchstart || primaryCoarse || anyCoarse;
  const tabletUa = isTabletUserAgent(userAgent, maxTouchPoints);
  const phoneUa = isPhoneUserAgent(userAgent);

  // Primary pointer is touch when the browser does NOT report a fine hover primary
  // pointer and indicates coarse/no-hover/touch capability, or on explicit touch-only
  // mobile/tablet platforms without an active fine hover pointer.
  const isTouchPrimary = (!primaryFineHover && (primaryNoHover || primaryCoarse || hasTouch))
    || ((tabletUa || phoneUa) && !anyFineHover);

  const canHover = primaryFineHover || anyFineHover;

  // Effective input modality: respects real-time pointer events on hybrid devices
  // (e.g. iPad + trackpad, touchscreen laptop, or tablet WebViews with inaccurate MQ).
  let activeInput;
  if (lastPointerType === "touch") {
    activeInput = "touch";
  } else if (lastPointerType === "mouse") {
    activeInput = "pointer";
  } else {
    activeInput = isTouchPrimary ? "touch" : "pointer";
  }

  // Hover-dependent interactions are usable only when a hover pointer is available
  // AND the user is not currently interacting via touch.
  const hoverCapable = activeInput === "pointer" && (canHover || lastPointerType === "mouse");

  // Device form factor: phone vs. tablet vs. desktop.
  let deviceType = "desktop";
  if (
    viewportWidth <= PHONE_MAX_WIDTH
    || (phoneUa && shortSide <= COMPACT_SHORT_SIDE_MAX)
    || (isTouchPrimary && shortSide > 0 && shortSide <= COMPACT_SHORT_SIDE_MAX)
  ) {
    deviceType = "phone";
  } else if (
    tabletUa
    || (isTouchPrimary && viewportWidth > PHONE_MAX_WIDTH && viewportWidth <= TABLET_MAX_WIDTH)
    || (activeInput === "touch" && hasTouch && viewportWidth > PHONE_MAX_WIDTH && viewportWidth <= TABLET_MAX_WIDTH)
  ) {
    deviceType = "tablet";
  }

  return {
    deviceType,
    isPhone: deviceType === "phone",
    isTablet: deviceType === "tablet",
    isDesktop: deviceType === "desktop",
    isCompactLayout: viewportWidth <= PHONE_MAX_WIDTH,
    hasTouch,
    isTouchPrimary,
    canHover,
    activeInput,
    hoverCapable,
  };
}

function readWindowSignals(lastPointerType = null) {
  if (typeof window === "undefined") {
    return {
      viewportWidth: 1280,
      viewportHeight: 800,
      maxTouchPoints: 0,
      hasOntouchstart: false,
      primaryFineHover: true,
      primaryNoHover: false,
      primaryCoarse: false,
      anyFineHover: true,
      anyCoarse: false,
      userAgent: "",
      lastPointerType,
    };
  }

  const mm = window.matchMedia?.bind(window);
  return {
    viewportWidth: Math.round(window.innerWidth || document.documentElement?.clientWidth || 0),
    viewportHeight: Math.round(window.innerHeight || document.documentElement?.clientHeight || 0),
    maxTouchPoints: typeof navigator !== "undefined" ? (navigator.maxTouchPoints || 0) : 0,
    hasOntouchstart: "ontouchstart" in window,
    primaryFineHover: readMediaMatch(mm, FINE_HOVER_QUERY),
    primaryNoHover: readMediaMatch(mm, NO_HOVER_QUERY),
    primaryCoarse: readMediaMatch(mm, COARSE_POINTER_QUERY),
    anyFineHover: readMediaMatch(mm, ANY_FINE_HOVER_QUERY),
    anyCoarse: readMediaMatch(mm, ANY_COARSE_POINTER_QUERY),
    userAgent: typeof navigator !== "undefined" ? (navigator.userAgent || "") : "",
    lastPointerType,
  };
}

function sameEnvironment(a, b) {
  if (!a || !b) return false;
  return a.deviceType === b.deviceType
    && a.isCompactLayout === b.isCompactLayout
    && a.hasTouch === b.hasTouch
    && a.isTouchPrimary === b.isTouchPrimary
    && a.canHover === b.canHover
    && a.activeInput === b.activeInput
    && a.hoverCapable === b.hoverCapable;
}

function applyDocumentAttributes(env) {
  if (typeof document === "undefined" || !document.documentElement) return;
  const root = document.documentElement;
  root.dataset.deviceType = env.deviceType;
  root.dataset.inputMode = env.activeInput;
  root.dataset.touchCapable = env.hasTouch ? "true" : "false";
  root.dataset.hoverCapable = env.hoverCapable ? "true" : "false";
}

let installed = false;
let currentEnv = null;
let lastPointerType = null;
let lastTouchTimestamp = 0;
const listeners = new Set();

function refreshEnvironment() {
  const next = resolveDeviceEnvironment(readWindowSignals(lastPointerType));
  if (sameEnvironment(currentEnv, next)) return currentEnv;
  currentEnv = next;
  applyDocumentAttributes(next);
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // Ignore subscriber errors so all listeners stay in sync.
    }
  }
  return next;
}

export function installDeviceEnvironment() {
  if (installed) return getDeviceEnvironment();
  installed = true;
  currentEnv = resolveDeviceEnvironment(readWindowSignals(lastPointerType));
  applyDocumentAttributes(currentEnv);

  if (typeof window === "undefined") return currentEnv;

  const queries = [
    FINE_HOVER_QUERY,
    NO_HOVER_QUERY,
    COARSE_POINTER_QUERY,
    ANY_FINE_HOVER_QUERY,
    ANY_COARSE_POINTER_QUERY,
    `(max-width: ${PHONE_MAX_WIDTH}px)`,
    `(max-width: ${TABLET_MAX_WIDTH}px)`,
  ];

  for (const query of queries) {
    const mq = window.matchMedia?.(query);
    mq?.addEventListener?.("change", refreshEnvironment);
  }

  window.addEventListener("resize", refreshEnvironment, { passive: true });
  window.addEventListener("orientationchange", refreshEnvironment, { passive: true });

  const handlePointerEvent = (event) => {
    const type = event.pointerType;
    if (type === "touch") {
      lastTouchTimestamp = performance.now();
      if (lastPointerType !== "touch") {
        lastPointerType = "touch";
        refreshEnvironment();
      }
      return;
    }

    if (type === "mouse") {
      // Ignore synthetic compatibility mouse events emitted right after a touch.
      if (performance.now() - lastTouchTimestamp < TOUCH_MOUSE_GUARD_MS) return;
      if (lastPointerType !== "mouse") {
        lastPointerType = "mouse";
        refreshEnvironment();
      }
    }
  };

  window.addEventListener("pointerdown", handlePointerEvent, { passive: true, capture: true });
  window.addEventListener("pointermove", handlePointerEvent, { passive: true, capture: true });

  return currentEnv;
}

export function getDeviceEnvironment() {
  if (!installed && typeof window !== "undefined") {
    return installDeviceEnvironment();
  }
  if (!currentEnv) {
    currentEnv = resolveDeviceEnvironment(readWindowSignals(lastPointerType));
  }
  return currentEnv;
}

export function subscribeDeviceEnvironment(listener) {
  if (typeof listener !== "function") return () => {};
  installDeviceEnvironment();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
