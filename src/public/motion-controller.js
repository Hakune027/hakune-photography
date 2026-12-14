const REVEAL_SELECTOR = ".reveal";
const RELEASE_EVENT = "hakune:content-motion-release";
const DEFAULT_ROOT_MARGIN = "0px 0px -14% 0px";

if (typeof document !== "undefined") {
  document.documentElement.dataset.motionSystem = "stable";
}

function associatedImages(element) {
  if (!element) return [];
  if (element.classList.contains("work-card__meta")) {
    const img = element.closest(".work-card")?.querySelector(".work-card__image img") || null;
    return img ? [img] : [];
  }
  return Array.from(element.querySelectorAll("img"));
}

function associatedImage(element) {
  return associatedImages(element)[0] || null;
}

function isElementInInitialRange(element) {
  const rect = element.getBoundingClientRect();
  return {
    inView: rect.bottom > 0 && rect.top < window.innerHeight * 0.86,
    passed: rect.bottom <= 0,
  };
}

function isDeferredImage(image) {
  return Boolean(image?.closest(".deferred-image-shell"));
}

function promoteLazyImage(image) {
  if (!image || image.complete || image.loading !== "lazy") return;
  image.loading = "eager";
  image.setAttribute("loading", "eager");
}

function decodeImage(image, signal) {
  if (!image) return Promise.resolve();
  if (image.dataset.motionDecoded === "true") return Promise.resolve();

  // Native lazy loading can defer a photograph indefinitely while the reveal
  // mask keeps its painted area at zero. Once the card itself reaches the
  // viewport, explicitly promote that image so loading and the reveal no
  // longer wait on each other.
  promoteLazyImage(image);

  return new Promise((resolve) => {
    let settled = false;
    let fallbackTimer = null;

    const finish = (markLoaded = false) => {
      if (settled) return;
      settled = true;
      image.removeEventListener("load", handleLoad);
      image.removeEventListener("error", handleError);
      signal?.removeEventListener("abort", handleAbort);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      if (markLoaded) {
        image.classList.add("is-loaded");
        image.dataset.motionDecoded = "true";
      }
      resolve();
    };

    const decode = () => {
      if (typeof image.decode !== "function") {
        finish(true);
        return;
      }
      image.decode().then(() => finish(true)).catch(() => finish(true));
    };

    const handleLoad = () => decode();
    const handleError = () => finish(false);
    const handleAbort = () => finish(false);

    if (signal?.aborted) {
      finish(false);
      return;
    }

    signal?.addEventListener("abort", handleAbort, { once: true });

    if (image.complete) {
      if (image.naturalWidth > 0) decode();
      else finish(false);
      return;
    }

    image.addEventListener("load", handleLoad, { once: true });
    image.addEventListener("error", handleError, { once: true });

    // Release only the container if decoding stalls. The image itself is not
    // marked as loaded until the browser really finishes decoding it.
    fallbackTimer = window.setTimeout(() => finish(false), 2200);
  });
}

function nextPaint(callback) {
  let firstFrame = null;
  let secondFrame = null;
  firstFrame = window.requestAnimationFrame(() => {
    secondFrame = window.requestAnimationFrame(callback);
  });
  return () => {
    if (firstFrame !== null) window.cancelAnimationFrame(firstFrame);
    if (secondFrame !== null) window.cancelAnimationFrame(secondFrame);
  };
}

export function notifyContentMotionReleased() {
  window.dispatchEvent(new CustomEvent(RELEASE_EVENT));
}

export function createRevealController(root, options = {}) {
  const rootMargin = options.rootMargin || DEFAULT_ROOT_MARGIN;
  const abortController = new AbortController();
  const { signal } = abortController;
  const pending = new Set();
  const queued = new Set();
  const scheduled = new Set();
  const revealFrames = new Set();
  let observer = null;
  let footerObserver = null;
  let destroyed = false;

  const motionPaused = () => document.documentElement.dataset.pageContentMotion === "paused";

  const revealNow = (element) => {
    scheduled.delete(element);
    if (destroyed || !element?.isConnected || element.classList.contains("is-visible")) return;
    queued.delete(element);
    element.classList.remove("is-motion-pending");
    element.classList.add("is-visible");
    element.dataset.motionState = "visible";
  };

  const queueReveal = (element) => {
    if (destroyed || !element?.isConnected || element.classList.contains("is-visible")) return;
    queued.add(element);
    element.dataset.motionState = "ready";

    if (motionPaused() || scheduled.has(element)) return;
    scheduled.add(element);

    const cancel = nextPaint(() => {
      revealFrames.delete(cancel);
      revealNow(element);
    });
    revealFrames.add(cancel);
  };

  const prepareReveal = async (element) => {
    if (destroyed || !element?.isConnected || element.classList.contains("is-visible")) return;
    if (pending.has(element)) return;

    pending.add(element);
    element.classList.add("is-motion-pending");
    element.dataset.motionState = "waiting";

    const images = associatedImages(element);
    const image = images[0] || null;
    const usesDeferredFrame = images.some(isDeferredImage);

    // Deferred frames must appear immediately as placeholders. Their own image
    // lifecycle starts the photographic reveal only after decoding completes.
    if (usesDeferredFrame) {
      images.forEach(promoteLazyImage);
    } else if (image) {
      await decodeImage(image, signal);
    }

    pending.delete(element);
    if (!destroyed && element.isConnected && element.classList.contains("is-in-viewport")) {
      queueReveal(element);
    }
  };

  const enterViewport = (element) => {
    if (destroyed || !element?.isConnected || element.classList.contains("is-visible")) return;
    element.classList.add("is-in-viewport");
    void prepareReveal(element);
  };

  const flushQueued = () => {
    if (destroyed || motionPaused()) return;
    queued.forEach((element) => queueReveal(element));
  };

  const handleRelease = () => flushQueued();

  const start = () => {
    if (destroyed || !root) return;

    const elements = Array.from(root.querySelectorAll(`${REVEAL_SELECTOR}:not(.is-visible)`));
    if (!elements.length) return;

    elements.forEach((element) => {
      // The waiting class is applied synchronously in a layout effect, before
      // the browser paints. This prevents a visible first frame without making
      // the page dependent on the observer for basic content visibility.
      element.classList.add("is-motion-pending");
      element.dataset.motionState = "waiting";

      const image = associatedImage(element);
      if (image?.complete && !isDeferredImage(image)) void decodeImage(image, signal);

      const { inView, passed } = isElementInInitialRange(element);
      if (inView || passed) enterViewport(element);
    });

    if (!("IntersectionObserver" in window)) {
      elements.forEach(enterViewport);
    } else {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const passedViewport = entry.boundingClientRect.bottom <= 0;
            if (!entry.isIntersecting && !passedViewport) return;

            enterViewport(entry.target);
            observer?.unobserve(entry.target);
          });
        },
        {
          threshold: 0.01,
          rootMargin,
        },
      );

      footerObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;

            enterViewport(entry.target);
            footerObserver?.unobserve(entry.target);
          });
        },
        {
          threshold: 0.01,
          rootMargin: "0px",
        },
      );

      elements.forEach((element) => {
        if (element.classList.contains("is-in-viewport")) return;

        if (element.classList.contains("site-footer")) {
          footerObserver.observe(element);
        } else {
          observer.observe(element);
        }
      });
    }

    window.addEventListener(RELEASE_EVENT, handleRelease);
  };

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    abortController.abort();
    observer?.disconnect();
    footerObserver?.disconnect();
    window.removeEventListener(RELEASE_EVENT, handleRelease);
    revealFrames.forEach((cancel) => cancel());
    revealFrames.clear();
    pending.clear();
    queued.clear();
    scheduled.clear();
  };

  return { start, destroy };
}
