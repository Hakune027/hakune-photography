import { useEffect, useRef } from "react";
import { ArrowDownRight } from "@phosphor-icons/react";
import {
  normalizeCollectionEntryStyle,
  resolveCollectionInkBloomConfig,
} from "../../../../collection-entry-style.js";
import { getDeviceEnvironment, subscribeDeviceEnvironment } from "../../../../shared/device-environment.js";
import { latestPhotoDate, localizedField, publicPhotoTitle } from "../../../photo-utils";
import { collectionHref } from "../../../route-utils";
import { CoverDraftingCorners, DeferredImage, SectionIntro } from "../../shared/index.js";
import {
  createNativeWheelTracker,
  createWheelStepGate,
  nearestSnapIndex,
  normalizeWheelDeltaY,
  resolveCollectionWheelStep,
} from "../utils/collection-snap.js";
import { InkBloomStage } from "./InkBloomStage.jsx";
import { WashiVeilStage } from "./WashiVeilStage.jsx";

export function CollectionOverview({ collections, photoMap, language, publicNumberMap }) {
  const sectionRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    const listEl = listRef.current;
    if (!sectionEl || !listEl || typeof window === "undefined") return undefined;

    const root = document.documentElement;
    const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let deviceEnv = getDeviceEnvironment();
    const gate = createWheelStepGate(640);
    const nativeTracker = createNativeWheelTracker(240, 1.2);
    let scrollRaf = 0;
    let nativeScrollEndCleanup = null;
    let isAnimating = false;
    let prevScrollBehavior = null;
    let activeSnapIdx = -1;
    let settleTimer = 0;
    let isPointerActive = false;
    let lastScrollY = window.scrollY;
    let lastWheelEventAt = 0;

    const getHeaderOffset = () => {
      const nav = document.querySelector(".archive-nav");
      return nav ? Math.round(nav.getBoundingClientRect().height) : 68;
    };

    const getItems = () => (
      Array.from(listEl.querySelectorAll(":scope > .collection-overview__item"))
    );

    const applySnapStates = (nextIndex) => {
      const items = getItems();
      if (!items.length) return;
      if (reduceMq.matches) {
        activeSnapIdx = -1;
        for (const item of items) delete item.dataset.snapState;
        return;
      }
      const clamped = Math.max(0, Math.min(items.length - 1, nextIndex));
      if (clamped === activeSnapIdx) return;
      activeSnapIdx = clamped;
      for (let i = 0; i < items.length; i += 1) {
        items[i].dataset.snapState = i === clamped ? "active" : (i < clamped ? "before" : "after");
      }
    };

    const cancelAnimatedScroll = () => {
      if (scrollRaf) {
        window.cancelAnimationFrame(scrollRaf);
        scrollRaf = 0;
      }
      if (nativeScrollEndCleanup) {
        nativeScrollEndCleanup();
        nativeScrollEndCleanup = null;
      }
      if (isAnimating) {
        isAnimating = false;
        if (prevScrollBehavior !== null) {
          root.style.scrollBehavior = prevScrollBehavior;
          prevScrollBehavior = null;
        }
      }
    };

    const clampScrollInstant = (targetY) => {
      const prev = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo({ top: targetY, left: 0, behavior: "instant" });
      root.style.scrollBehavior = prev;
      lastScrollY = targetY;
    };

    const animateScrollTo = (targetY, { durationMs = 640, easing = "in-out" } = {}) => {
      cancelAnimatedScroll();
      nativeTracker.reset();
      const initialY = window.scrollY;
      if (Math.abs(targetY - initialY) < 2) {
        clampScrollInstant(targetY);
        return;
      }
      const direction = targetY >= initialY ? 1 : -1;
      isAnimating = true;
      prevScrollBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      let startY = null;
      let startTime = null;
      let lastFrameY = initialY;

      const tick = (now) => {
        const actualY = window.scrollY;
        if (startY === null) {
          startY = direction > 0
            ? Math.min(targetY, Math.max(initialY, actualY))
            : Math.max(targetY, Math.min(initialY, actualY));
          lastFrameY = startY;
          startTime = now - 16;
        } else if (direction > 0 ? actualY > lastFrameY : actualY < lastFrameY) {
          lastFrameY = direction > 0 ? Math.min(targetY, actualY) : Math.max(targetY, actualY);
        }

        const distance = targetY - startY;
        const progress = Math.min(1, Math.max(0, (now - startTime) / durationMs));
        const eased = easing === "out"
          ? 1 - Math.pow(1 - progress, 3)
          : (progress < 0.5
              ? 4 * progress * progress * progress
              : 1 - Math.pow(-2 * progress + 2, 3) / 2);
        const rawNextY = progress < 1 ? Math.round(startY + distance * eased) : targetY;
        const nextY = direction > 0
          ? Math.min(targetY, Math.max(lastFrameY, rawNextY))
          : Math.max(targetY, Math.min(lastFrameY, rawNextY));
        lastFrameY = nextY;
        lastScrollY = nextY;
        if (Math.abs(actualY - nextY) >= 1) {
          window.scrollTo({ top: nextY, left: 0, behavior: "instant" });
        }
        if (progress < 1) {
          scrollRaf = window.requestAnimationFrame(tick);
        } else {
          if (Math.abs(window.scrollY - targetY) >= 1) {
            lastScrollY = targetY;
            window.scrollTo({ top: targetY, left: 0, behavior: "instant" });
          }
          scrollRaf = 0;
          isAnimating = false;
          if (prevScrollBehavior !== null) {
            root.style.scrollBehavior = prevScrollBehavior;
            prevScrollBehavior = null;
          }
        }
      };

      scrollRaf = window.requestAnimationFrame(tick);
    };

    // Use the browser's compositor-thread smooth scroll when taking over from an
    // active native wheel coast (boundary entry / overshoot / settle). Replacing
    // the in-flight compositor animation atomically avoids main-thread vs
    // compositor tug-of-war jitter.
    const nativeSmoothScrollTo = (targetY, maxWaitMs = 560) => {
      cancelAnimatedScroll();
      nativeTracker.reset();
      if (Math.abs(targetY - window.scrollY) < 2) {
        clampScrollInstant(targetY);
        return;
      }
      isAnimating = true;
      lastScrollY = targetY;
      const startedAt = performance.now();

      const finish = () => {
        if (nativeScrollEndCleanup) {
          nativeScrollEndCleanup();
          nativeScrollEndCleanup = null;
        }
        isAnimating = false;
        lastScrollY = window.scrollY;
        syncSnapState();
      };

      const onScrollEnd = () => {
        if (performance.now() - startedAt < 60 && Math.abs(window.scrollY - targetY) > 4) {
          return;
        }
        finish();
      };

      const fallbackTimer = window.setTimeout(finish, maxWaitMs);
      window.addEventListener("scrollend", onScrollEnd, { passive: true });
      nativeScrollEndCleanup = () => {
        window.clearTimeout(fallbackTimer);
        window.removeEventListener("scrollend", onScrollEnd);
      };

      window.scrollTo({ top: targetY, left: 0, behavior: "smooth" });
    };

    const getDocumentTop = (el) => {
      let top = 0;
      let node = el;
      while (node) {
        top += node.offsetTop;
        node = node.offsetParent;
      }
      return top;
    };

    const measureSnapGeometry = () => {
      const items = getItems();
      if (!items.length) return null;
      const headerOffset = getHeaderOffset();
      // Use offsetTop / offsetHeight instead of getBoundingClientRect() so CSS
      // transform (translateY / scale) on before/after snap states never skews targets.
      const targets = items.map((item) => (
        Math.max(0, Math.round(getDocumentTop(item) - headerOffset))
      ));
      const lastItem = items[items.length - 1];
      const listEndScrollY = Math.round(getDocumentTop(lastItem) + lastItem.offsetHeight - headerOffset);
      const sectionTopScrollY = Math.max(0, Math.round(getDocumentTop(sectionEl) - headerOffset));
      const availHeight = Math.max(240, window.innerHeight - headerOffset);
      const maxScrollY = Math.max(0, root.scrollHeight - window.innerHeight);
      return { targets, listEndScrollY, sectionTopScrollY, availHeight, maxScrollY };
    };

    const isWideSnapEnabled = () => (
      !reduceMq.matches && window.innerWidth >= 961 && deviceEnv.hoverCapable
    );

    const syncSnapState = () => {
      if (isAnimating) return;
      delete root.dataset.collectionSnap;
      if (!isWideSnapEnabled()) {
        activeSnapIdx = -1;
        for (const item of getItems()) delete item.dataset.snapState;
        return;
      }
      const geom = measureSnapGeometry();
      if (!geom) return;
      applySnapStates(nearestSnapIndex(geom.targets, window.scrollY));
    };

    const scheduleScrollSettle = (delayMs = 140) => {
      window.clearTimeout(settleTimer);
      if (!isWideSnapEnabled() || isAnimating || isPointerActive || !deviceEnv.hoverCapable) return;
      settleTimer = window.setTimeout(() => {
        if (!isWideSnapEnabled() || isAnimating || isPointerActive) return;
        const geom = measureSnapGeometry();
        if (!geom) return;
        const y = window.scrollY;
        const first = geom.targets[0];
        const last = geom.targets[geom.targets.length - 1];
        if (y < first - 16 || y > last + 16) return;
        const idx = nearestSnapIndex(geom.targets, y);
        const targetY = geom.targets[idx];
        if (Math.abs(y - targetY) > 6) {
          applySnapStates(idx);
          nativeSmoothScrollTo(targetY, 440);
        }
      }, delayMs);
    };

    const onWheel = (event) => {
      if (!isWideSnapEnabled() || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (document.body.style.overflow === "hidden" || document.querySelector(".lightbox")) return;

      const now = performance.now();
      lastWheelEventAt = now;
      const deltaY = normalizeWheelDeltaY(event.deltaY, event.deltaMode, window.innerHeight);
      if (deltaY === 0) return;

      if (isAnimating) {
        if (Math.abs(deltaY) >= 4) gate.evaluate(now, deltaY);
        event.preventDefault();
        return;
      }

      if (Math.abs(deltaY) < 4) {
        if (gate.isLocked(now)) event.preventDefault();
        return;
      }

      const gateState = gate.evaluate(now, deltaY);
      if (gateState === "absorb") {
        event.preventDefault();
        return;
      }

      const geom = measureSnapGeometry();
      if (!geom) return;

      const currentY = window.scrollY;
      const projectedScrollY = nativeTracker.project(now, currentY, deltaY);
      const step = resolveCollectionWheelStep({
        scrollY: currentY,
        projectedScrollY,
        deltaY,
        ...geom,
      });

      if (!step) {
        nativeTracker.record(now, currentY, deltaY);
        return;
      }

      event.preventDefault();
      window.clearTimeout(settleTimer);
      nativeTracker.reset();

      if (step.mode === "item" && step.index >= 0) {
        applySnapStates(step.index);
      }

      const isBoundaryEntry = step.mode === "item"
        && (currentY < geom.targets[0] - 12 || currentY > geom.targets[geom.targets.length - 1] + 12);

      if (isBoundaryEntry) {
        const dist = Math.abs(step.targetScrollY - currentY);
        const durationMs = Math.round(Math.max(360, Math.min(580, 280 + dist * 0.42)));
        gate.commit(now, deltaY, "item", durationMs);
        nativeSmoothScrollTo(step.targetScrollY, durationMs + 140);
      } else if (step.mode === "exit-top" || step.mode === "exit-bottom") {
        const dist = Math.abs(step.targetScrollY - currentY);
        const durationMs = Math.round(Math.max(460, Math.min(640, 380 + dist * 0.3)));
        gate.commit(now, deltaY, step.mode, durationMs);
        animateScrollTo(step.targetScrollY, { durationMs, easing: "in-out" });
      } else {
        const durationMs = 640;
        gate.commit(now, deltaY, "item", durationMs);
        animateScrollTo(step.targetScrollY, { durationMs, easing: "in-out" });
      }
    };

    const onPointerStart = () => {
      isPointerActive = true;
      lastWheelEventAt = 0;
      window.clearTimeout(settleTimer);
      nativeTracker.reset();
      if (isAnimating) {
        cancelAnimatedScroll();
        gate.reset();
        syncSnapState();
      }
    };

    const onPointerEnd = () => {
      if (!isPointerActive) return;
      isPointerActive = false;
      scheduleScrollSettle(120);
    };

    const onManualInterrupt = () => {
      lastWheelEventAt = 0;
      window.clearTimeout(settleTimer);
      nativeTracker.reset();
      if (isAnimating) {
        cancelAnimatedScroll();
        gate.reset();
        syncSnapState();
      }
    };

    const onScroll = () => {
      const currentY = window.scrollY;
      const prevY = lastScrollY;
      lastScrollY = currentY;

      // Catch passive wheel-driven compositor coasts inside a pre-boundary braking
      // zone so they smoothly decelerate onto first/last target without overshooting.
      const now = performance.now();
      if (
        isWideSnapEnabled()
        && deviceEnv.hoverCapable
        && !isAnimating
        && !isPointerActive
        && now - lastWheelEventAt < 1800
      ) {
        const geom = measureSnapGeometry();
        if (geom) {
          const first = geom.targets[0];
          const last = geom.targets[geom.targets.length - 1];
          const brakeMargin = Math.min(geom.availHeight * 0.24, 190);
          if (currentY > prevY && prevY < first - 4 && currentY >= first - brakeMargin) {
            window.clearTimeout(settleTimer);
            nativeTracker.reset();
            applySnapStates(0);
            const dist = Math.abs(first - currentY);
            const lockMs = Math.round(Math.max(320, Math.min(500, 260 + dist * 0.7)));
            gate.commit(now, 100, "item", lockMs);
            nativeSmoothScrollTo(first, lockMs + 140);
            return;
          }
          if (currentY < prevY && prevY > last + 4 && currentY <= last + brakeMargin) {
            window.clearTimeout(settleTimer);
            nativeTracker.reset();
            applySnapStates(geom.targets.length - 1);
            const dist = Math.abs(currentY - last);
            const lockMs = Math.round(Math.max(320, Math.min(500, 260 + dist * 0.7)));
            gate.commit(now, -100, "item", lockMs);
            nativeSmoothScrollTo(last, lockMs + 140);
            return;
          }
        }
      }

      syncSnapState();
      if (!isAnimating && !isPointerActive) {
        scheduleScrollSettle(140);
      }
    };

    const unsubscribeEnv = subscribeDeviceEnvironment((nextEnv) => {
      deviceEnv = nextEnv;
      if (!nextEnv.hoverCapable) {
        window.clearTimeout(settleTimer);
        cancelAnimatedScroll();
        nativeTracker.reset();
        gate.reset();
      }
      syncSnapState();
    });

    syncSnapState();
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", syncSnapState, { passive: true });
    window.addEventListener("pointerdown", onPointerStart, { passive: true });
    window.addEventListener("pointerup", onPointerEnd, { passive: true });
    window.addEventListener("pointercancel", onPointerEnd, { passive: true });
    window.addEventListener("touchstart", onPointerStart, { passive: true });
    window.addEventListener("touchend", onPointerEnd, { passive: true });
    window.addEventListener("keydown", onManualInterrupt, { passive: true });
    reduceMq.addEventListener?.("change", syncSnapState);

    return () => {
      window.clearTimeout(settleTimer);
      cancelAnimatedScroll();
      nativeTracker.reset();
      gate.reset();
      delete root.dataset.collectionSnap;
      for (const item of getItems()) delete item.dataset.snapState;
      unsubscribeEnv();
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", syncSnapState);
      window.removeEventListener("pointerdown", onPointerStart);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      window.removeEventListener("touchstart", onPointerStart);
      window.removeEventListener("touchend", onPointerEnd);
      window.removeEventListener("keydown", onManualInterrupt);
      reduceMq.removeEventListener?.("change", syncSnapState);
    };
  }, [collections.length]);

  return (
    <section ref={sectionRef} className="collection-overview" id="collections" aria-labelledby="collections-title">
      <SectionIntro
        label={`COLLECTIONS / ${language === "zh" ? "摄影分类" : "写真分類"}`}
        title={language === "zh" ? "从一组影像开始" : "ひとつのまとまりから"}
        english="SELECTED PHOTOGRAPHIC COLLECTIONS"
        description={language === "zh" ? "每个分类收录一段独立的观看路径。选择其一，沿着章节与影像逐步展开。" : "各分類には、それぞれ異なる視線の流れが収められている。ひとつを選び、章と写真を順に辿る。"}
      />

      <ol ref={listRef} className="collection-overview__list">
        {(() => {
          let editorialCount = 0;
          return collections.map((collection, index) => {
            const cover = photoMap.get(collection.coverPhotoId) || photoMap.get(collection.photoIds[0]);
            const coverPublicNumber = cover ? publicNumberMap.get(cover.id) || "—" : "—";
            const coverDisplayTitle = cover ? publicPhotoTitle(cover, language, coverPublicNumber) : "";
            const entryStyle = normalizeCollectionEntryStyle(collection.entryStyle);
            const isInkBloom = entryStyle === "ink-bloom";
            const isWashiVeil = entryStyle === "washi-veil";
            const isReversed = entryStyle === "editorial" && (editorialCount++ % 2 === 1);
            const rawCollectionTitle = localizedField(collection, "title", language);
            const collectionTitle = rawCollectionTitle.replace(/\n/g, " ");
            const collectionIntro = localizedField(collection, "intro", language).replace(/\n/g, " ");
            const updatedDate = latestPhotoDate(collection, photoMap);
            const entryCueLabel = language === "zh" ? "进入作品集" : "作品集を見る";
            const backPhoto = isWashiVeil
              ? (photoMap.get(collection.washiBackPhotoId)
                || collection.photoIds
                  .map((photoId) => photoMap.get(photoId))
                  .find((photo) => photo && photo.id !== cover?.id)
                || cover)
              : null;
            const backDisplayTitle = backPhoto
              ? publicPhotoTitle(backPhoto, language, publicNumberMap.get(backPhoto.id) || "—")
              : "";
            const inkBloomConfig = isInkBloom
              ? resolveCollectionInkBloomConfig(collection, {
                  language,
                  updatedDate,
                  photoCount: collection.photoIds.length,
                })
              : null;
            const itemClassName = [
              "collection-overview__item",
              "reveal",
              isInkBloom
                ? "collection-overview__item--ink-bloom"
                : (isWashiVeil ? "collection-overview__item--washi-veil" : "collection-overview__item--editorial"),
              isReversed ? "collection-overview__item--reverse" : "",
            ].filter(Boolean).join(" ");

            return (
              <li
                className={itemClassName}
                data-category-id={collection.id}
                key={collection.id}
              >
                {isInkBloom ? (
                  <div className="collection-overview__ink-stage cover-drafting-frame">
                    <CoverDraftingCorners />
                    <a
                      className="collection-overview__ink-link"
                      href={collectionHref(collection)}
                      aria-label={`${entryCueLabel}：${collectionTitle}${collection.titleEn ? ` (${collection.titleEn})` : ""} · ${collection.photoIds.length} PHOTOGRAPHS`}
                    >
                      <InkBloomStage
                        src={cover?.src || ""}
                        alt={cover?.alt || coverDisplayTitle}
                        config={inkBloomConfig}
                        embeddedInLink
                        entryCueLabel={entryCueLabel}
                        loading={index < 2 ? "eager" : "lazy"}
                      />
                    </a>
                  </div>
                ) : isWashiVeil ? (
                  <WashiVeilStage
                    href={collectionHref(collection)}
                    ariaLabel={`${entryCueLabel}：${collectionTitle}${collection.titleEn ? ` (${collection.titleEn})` : ""} · ${collection.photoIds.length} PHOTOGRAPHS`}
                    language={language}
                    title={rawCollectionTitle}
                    titleEn={collection.titleEn || ""}
                    verse={collectionIntro}
                    photoCount={collection.photoIds.length}
                    backSrc={backPhoto?.src || ""}
                    backAlt={backPhoto?.alt || backDisplayTitle}
                    frontSrc={cover?.src || ""}
                    frontAlt={cover?.alt || coverDisplayTitle}
                    inkMode={collection.washiInkMode}
                    entryCueLabel={entryCueLabel}
                    loading={index < 2 ? "eager" : "lazy"}
                  />
                ) : (
                  <>
                    <div className="collection-overview__image cover-drafting-frame">
                      <CoverDraftingCorners />
                      <a
                        className="cover-drafting-frame__media"
                        href={collectionHref(collection)}
                      >
                        {cover && <DeferredImage src={cover.src} alt={cover.alt || coverDisplayTitle} loading={index < 2 ? "eager" : "lazy"} />}
                      </a>
                    </div>
                    <div className="collection-overview__copy">
                      <h3 lang={language === "zh" ? "zh-CN" : "ja"}>{collectionTitle}</h3>
                      <p className="collection-overview__english">{collection.titleEn}</p>
                      <p className="collection-overview__description" lang={language === "zh" ? "zh-CN" : "ja"}>{localizedField(collection, "intro", language).replace(/\n/g, " ")}</p>
                      <dl>
                        <div><dt>UPDATED</dt><dd>{updatedDate}</dd></div>
                        <div><dt>VOLUME</dt><dd>{collection.photoIds.length} PHOTOGRAPHS</dd></div>
                      </dl>
                      <a className="text-link collection-overview__cue" href={collectionHref(collection)}>
                        <span>{entryCueLabel}</span><ArrowDownRight size={15} weight="thin" aria-hidden="true" />
                      </a>
                    </div>
                  </>
                )}
              </li>
            );
          });
        })()}
      </ol>
    </section>
  );
}
