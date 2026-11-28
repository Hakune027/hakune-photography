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
      const startY = window.scrollY;
      const distance = targetY - startY;
      if (Math.abs(distance) < 2) {
        clampScrollInstant(targetY);
        return;
      }
      isAnimating = true;
      prevScrollBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      // Synchronously cancel any queued browser compositor smooth-wheel momentum
      // so this RAF glide owns 100% of the motion with zero overshoot or pull-back.
      window.scrollTo({ top: startY, left: 0, behavior: "instant" });
      lastScrollY = startY;
      const startTime = performance.now();

      const tick = (now) => {
        const progress = Math.min(1, (now - startTime) / durationMs);
        const eased = easing === "out"
          ? 1 - Math.pow(1 - progress, 3)
          : (progress < 0.5
              ? 4 * progress * progress * progress
              : 1 - Math.pow(-2 * progress + 2, 3) / 2);
        const nextY = progress < 1 ? Math.round(startY + distance * eased) : targetY;
        lastScrollY = nextY;
        window.scrollTo(0, nextY);
        if (progress < 1) {
          scrollRaf = window.requestAnimationFrame(tick);
        } else {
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
      !reduceMq.matches && window.innerWidth >= 961
    );

    const syncSnapState = () => {
      if (isAnimating) return;
      if (!isWideSnapEnabled()) {
        delete root.dataset.collectionSnap;
        activeSnapIdx = -1;
        for (const item of getItems()) delete item.dataset.snapState;
        return;
      }
      const geom = measureSnapGeometry();
      if (!geom) {
        delete root.dataset.collectionSnap;
        return;
      }
      applySnapStates(nearestSnapIndex(geom.targets, window.scrollY));

      // Desktop mouse/trackpad uses the unified RAF wheel stepper; wide-screen touch
      // devices (e.g. tablets in landscape) pre-arm native CSS mandatory snap
      // slightly ahead of the boundary so fast finger flings never overshoot entry 0.
      if (deviceEnv.hoverCapable) {
        delete root.dataset.collectionSnap;
        return;
      }
      const y = window.scrollY;
      const first = geom.targets[0];
      const last = geom.targets[geom.targets.length - 1];
      const armMargin = geom.availHeight * 0.45;
      if (y >= first - armMargin && y <= last + armMargin) {
        root.dataset.collectionSnap = "mandatory";
      } else {
        delete root.dataset.collectionSnap;
      }
    };

    const schedulePointerReleaseSettle = () => {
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
          animateScrollTo(targetY, { durationMs: 360, easing: "out" });
        }
      }, 120);
    };

    const onWheel = (event) => {
      if (!isWideSnapEnabled() || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (document.body.style.overflow === "hidden" || document.querySelector(".lightbox")) return;

      const now = performance.now();
      lastWheelEventAt = now;
      const deltaY = normalizeWheelDeltaY(event.deltaY, event.deltaMode, window.innerHeight);
      if (Math.abs(deltaY) < 4) return;

      if (isAnimating) {
        gate.evaluate(now, deltaY);
        event.preventDefault();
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
        const durationMs = Math.round(Math.max(320, Math.min(540, 260 + dist * 0.42)));
        gate.commit(now, deltaY, "item", durationMs);
        animateScrollTo(step.targetScrollY, { durationMs, easing: "out" });
      } else if (step.mode === "exit-top" || step.mode === "exit-bottom") {
        const durationMs = 440;
        gate.commit(now, deltaY, step.mode, durationMs);
        animateScrollTo(step.targetScrollY, { durationMs, easing: "out" });
      } else {
        const durationMs = 640;
        gate.commit(now, deltaY, "item", durationMs);
        animateScrollTo(step.targetScrollY, { durationMs, easing: "in-out" });
      }
    };

    const onPointerStart = () => {
      isPointerActive = true;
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
      schedulePointerReleaseSettle();
    };

    const onManualInterrupt = () => {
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

      // Last-resort guardrail: if a non-prevented wheel coast still crosses the
      // snap boundary (e.g. OS-level acceleration), pin it to the boundary immediately.
      if (
        isWideSnapEnabled()
        && deviceEnv.hoverCapable
        && !isAnimating
        && !isPointerActive
        && performance.now() - lastWheelEventAt < 600
      ) {
        const geom = measureSnapGeometry();
        if (geom) {
          const first = geom.targets[0];
          const last = geom.targets[geom.targets.length - 1];
          if (prevY < first - 4 && currentY >= first) {
            window.clearTimeout(settleTimer);
            nativeTracker.reset();
            clampScrollInstant(first);
            applySnapStates(0);
            gate.commit(performance.now(), 100, "item", 420);
            return;
          }
          if (prevY > last + 4 && currentY <= last) {
            window.clearTimeout(settleTimer);
            nativeTracker.reset();
            clampScrollInstant(last);
            applySnapStates(geom.targets.length - 1);
            gate.commit(performance.now(), -100, "item", 420);
            return;
          }
        }
      }

      syncSnapState();
    };

    const unsubscribeEnv = subscribeDeviceEnvironment((nextEnv) => {
      deviceEnv = nextEnv;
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
