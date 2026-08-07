import { useLayoutEffect, useRef, useState } from "react";

export function DeferredImage({ src, alt = "", className = "", shellClassName = "", showPlaceholder = true, minimumPlaceholderMs = 420, ...imgProps }) {
  const shellRef = useRef(null);
  const imageRef = useRef(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [placeholderVisible, setPlaceholderVisible] = useState(false);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const image = imageRef.current;
    let cancelled = false;
    let resizeObserver = null;
    let entranceFrame = 0;
    let entranceSettleFrame = 0;
    let entranceTimer = 0;
    let displayFrame = 0;
    let completedFrames = 0;
    let imageReady = false;
    let placeholderReady = !showPlaceholder;

    setIsLoaded(false);
    setPlaceholderVisible(false);

    const syncPlaceholderToImage = () => {
      if (!shell || !image) return;

      const imageWidth = image.offsetWidth;
      const imageHeight = image.offsetHeight;
      if (imageWidth <= 0 || imageHeight <= 0) return;

      // The image can become narrower than its shell when a portrait reaches a
      // height limit. Keep the drafting placeholder tied to the actual image
      // layout box instead of the wider shell so its border can never leak out.
      const left = image.offsetLeft;
      const top = image.offsetTop;
      const right = Math.max(0, shell.clientWidth - left - imageWidth);
      const bottom = Math.max(0, shell.clientHeight - top - imageHeight);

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
      if (cancelled || !showPlaceholder) return;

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
      syncPlaceholderToImage();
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

    if (typeof ResizeObserver !== "undefined" && shell) {
      resizeObserver = new ResizeObserver(syncPlaceholderToImage);
      resizeObserver.observe(shell);
      resizeObserver.observe(image);
    }

    if (image.complete && image.naturalWidth > 0) finalize();
    else image.addEventListener("load", finalize);

    syncPlaceholderToImage();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(entranceFrame);
      window.cancelAnimationFrame(entranceSettleFrame);
      window.cancelAnimationFrame(displayFrame);
      window.clearTimeout(entranceTimer);
      resizeObserver?.disconnect();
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
        src={src}
        alt={alt}
        className={`${className}${isLoaded ? `${className ? " " : ""}is-loaded` : ""}`}
        {...imgProps}
      />
      {showPlaceholder ? <span className="deferred-image-placeholder" aria-hidden="true" /> : null}
    </span>
  );
}
