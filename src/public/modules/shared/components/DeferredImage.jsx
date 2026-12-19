import { useLayoutEffect, useRef, useState } from "react";
import { photoProps } from "../utils/media.js";

let sharedResizeObserver = null;
const resizeCallbacks = new WeakMap();

function observeResize(element, callback) {
  if (typeof ResizeObserver === "undefined" || !element) return () => {};
  if (!sharedResizeObserver) {
    sharedResizeObserver = new ResizeObserver((entries) => {
      const seen = new Set();
      for (const entry of entries) {
        const fn = resizeCallbacks.get(entry.target);
        if (fn && !seen.has(fn)) {
          seen.add(fn);
          fn();
        }
      }
    });
  }
  resizeCallbacks.set(element, callback);
  sharedResizeObserver.observe(element);
  return () => {
    resizeCallbacks.delete(element);
    sharedResizeObserver?.unobserve(element);
  };
}

export function DeferredImage({ src, alt = "", className = "", shellClassName = "", showPlaceholder = true, minimumPlaceholderMs = 420, onReady, fullSize = false, sizes, ...imgProps }) {
  const shellRef = useRef(null);
  const imageRef = useRef(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const [isLoaded, setIsLoaded] = useState(false);
  const [placeholderVisible, setPlaceholderVisible] = useState(false);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const image = imageRef.current;
    let cancelled = false;
    let unobserveShell = null;
    let unobserveImage = null;
    let entranceFrame = 0;
    let entranceSettleFrame = 0;
    let entranceTimer = 0;
    let displayFrame = 0;
    let completedFrames = 0;
    let imageReady = false;
    let placeholderReady = !showPlaceholder;

    if (!showPlaceholder && image && image.complete && image.naturalWidth > 0) {
      setIsLoaded(true);
      setPlaceholderVisible(false);
      onReadyRef.current?.();
      return () => {
        cancelled = true;
      };
    }

    setIsLoaded(false);
    setPlaceholderVisible(false);

    const syncPlaceholderToImage = () => {
      if (!showPlaceholder || !shell || !image) return;

      const imageWidth = image.offsetWidth;
      const imageHeight = image.offsetHeight;
      if (imageWidth <= 0 || imageHeight <= 0) return;

      const computed = window.getComputedStyle(image);
      const intrinsicWidth = image.naturalWidth || Number(image.getAttribute("width")) || 0;
      const intrinsicHeight = image.naturalHeight || Number(image.getAttribute("height")) || 0;
      let renderedWidth = imageWidth;
      let renderedHeight = imageHeight;

      if (intrinsicWidth > 0 && intrinsicHeight > 0 && (computed.objectFit === "contain" || computed.objectFit === "scale-down")) {
        const containScale = Math.min(imageWidth / intrinsicWidth, imageHeight / intrinsicHeight);
        const scale = computed.objectFit === "scale-down" ? Math.min(1, containScale) : containScale;
        renderedWidth = intrinsicWidth * scale;
        renderedHeight = intrinsicHeight * scale;
      }

      // Tie the drafting placeholder to the actual painted image area so
      // letterboxed narrow portraits never let the border leak out on the sides.
      const left = Math.max(0, image.offsetLeft + (imageWidth - renderedWidth) / 2);
      const top = Math.max(0, image.offsetTop + (imageHeight - renderedHeight) / 2);
      const right = Math.max(0, shell.clientWidth - left - renderedWidth);
      const bottom = Math.max(0, shell.clientHeight - top - renderedHeight);

      shell.style.setProperty("--deferred-image-box-left", `${left}px`);
      shell.style.setProperty("--deferred-image-box-top", `${top}px`);
      shell.style.setProperty("--deferred-image-box-right", `${right}px`);
      shell.style.setProperty("--deferred-image-box-bottom", `${bottom}px`);
    };

    const clipPathIsComplete = (value) => {
      if (!value || value === "none") return true;
      const match = value.match(/^inset\(([^)]*)\)$/);
      if (!match) return false;
      const values = match[1].split(/\s+round\s+/)[0].match(/-?\d*\.?\d+/g) || [];
      return values.length > 0 && values.every((entry) => Math.abs(Number(entry)) < 0.01);
    };

    const waitForDisplayedImage = () => {
      if (cancelled || !showPlaceholder || !image) return;

      const computed = window.getComputedStyle(image);
      const isComplete = Number(computed.opacity) >= 0.99 && clipPathIsComplete(computed.clipPath);
      completedFrames = isComplete ? completedFrames + 1 : 0;

      if (completedFrames >= 2) {
        setPlaceholderVisible(false);
        return;
      }

      displayFrame = window.requestAnimationFrame(waitForDisplayedImage);
    };

    const startImageReveal = () => {
      if (cancelled || !imageReady || !placeholderReady) return;
      setIsLoaded(true);
      onReadyRef.current?.();
      if (showPlaceholder) displayFrame = window.requestAnimationFrame(waitForDisplayedImage);
    };

    if (showPlaceholder) {
      entranceFrame = window.requestAnimationFrame(() => {
        entranceSettleFrame = window.requestAnimationFrame(() => {
          if (cancelled) return;
          syncPlaceholderToImage();
          setPlaceholderVisible(true);
          entranceTimer = window.setTimeout(() => {
            if (cancelled) return;
            placeholderReady = true;
            startImageReveal();
          }, minimumPlaceholderMs);
        });
      });
    }

    if (!image) {
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(entranceFrame);
        window.cancelAnimationFrame(entranceSettleFrame);
        window.cancelAnimationFrame(displayFrame);
        window.clearTimeout(entranceTimer);
      };
    }

    const finish = () => {
      if (showPlaceholder) syncPlaceholderToImage();
      imageReady = true;
      startImageReveal();
    };

    const finalize = () => {
      if (typeof image.decode !== "function") {
        finish();
        return;
      }
      image.decode().then(finish).catch(finish);
    };

    if (showPlaceholder && shell) {
      unobserveShell = observeResize(shell, syncPlaceholderToImage);
      unobserveImage = observeResize(image, syncPlaceholderToImage);
      syncPlaceholderToImage();
    }

    if (image.complete && image.naturalWidth > 0) finalize();
    else image.addEventListener("load", finalize);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(entranceFrame);
      window.cancelAnimationFrame(entranceSettleFrame);
      window.cancelAnimationFrame(displayFrame);
      window.clearTimeout(entranceTimer);
      unobserveShell?.();
      unobserveImage?.();
      image.removeEventListener("load", finalize);
    };
  }, [minimumPlaceholderMs, showPlaceholder, src]);

  const resolvedShellClassName = [
    "deferred-image-shell",
    shellClassName,
    showPlaceholder && placeholderVisible ? "is-placeholder-visible" : "",
    isLoaded ? "is-loaded" : "",
    !showPlaceholder ? "without-placeholder" : "",
  ].filter(Boolean).join(" ");

  return (
    <span ref={shellRef} className={resolvedShellClassName}>
      <img
        ref={imageRef}
        {...photoProps(src, { fullSize, loading: imgProps.loading, sizes })}
        alt={alt}
        className={`${className}${isLoaded ? `${className ? " " : ""}is-loaded` : ""}`}
        {...imgProps}
      />
      {showPlaceholder ? <span className="deferred-image-placeholder" aria-hidden="true" /> : null}
    </span>
  );
}
