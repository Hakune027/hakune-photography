import { useEffect, useLayoutEffect, useRef } from "react";
import { ArrowDownRight } from "@phosphor-icons/react";
import {
  normalizeCollectionEntryStyle,
  resolveCollectionInkBloomConfig,
} from "../../../../shared/layouts/collection-entry-style.js";
import { getDeviceEnvironment, subscribeDeviceEnvironment } from "../../../../shared/device-environment.js";
import { latestPhotoDate, localizedField, publicPhotoTitle } from "../../../photo-utils";
import { collectionHref } from "../../../route-utils";
import { CoverDraftingCorners, DeferredImage, FooterMascot, SectionIntro, fullImage } from "../../shared/index.js";
import {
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
  const snapControllerRef = useRef(null);
  const prevLanguageRef = useRef(language);

  useEffect(() => {
    const sectionEl = sectionRef.current;
    const listEl = listRef.current;
    if (!sectionEl || !listEl || typeof window === "undefined") return undefined;

    const root = document.documentElement;
    const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let deviceEnv = getDeviceEnvironment();
    const gate = createWheelStepGate(640);

    // Unified single-owner rAF scroll engine ("idle" | "free" | "snap").
    // Owning vertical wheel input across the whole page while wide snap is active
    // prevents the browser compositor from starting uncontrolled impulse smooth
    // scrolls that overshoot boundaries or fight JS snap animations.
    let mode = "idle";
    let rafId = 0;
    let currentY = window.scrollY;
    let lastWrittenY = Math.round(window.scrollY);
    let currentVelocity = 0;
    let lastTickAt = 0;
    let freeTargetY = window.scrollY;
    let snapStartY = 0;
    let snapTargetY = 0;
    let snapStartTime = null;
    let snapDurationMs = 640;
    let snapEasing = "in-out";

    let prevScrollBehavior = null;
    let activeSnapIdx = -1;
    let settledSnapIdx = -1;
    let settleTimer = 0;
    let isPointerActive = false;
    let pointerDownScrollY = window.scrollY;
    let disposed = false;

    const getHeaderOffset = () => {
      const nav = document.querySelector(".archive-nav");
      return nav ? Math.round(nav.getBoundingClientRect().height) : 68;
    };

    const getItems = () => (
      Array.from(listEl.querySelectorAll(":scope > .collection-overview__item"))
    );

    const hasScrollableAncestor = (target, deltaY) => {
      let node = target instanceof Element ? target : target?.parentElement;
      while (node && node !== document.body && node !== document.documentElement) {
        const style = window.getComputedStyle(node);
        const overflowY = style.overflowY;
        if (
          (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay")
          && node.scrollHeight > node.clientHeight + 1
        ) {
          if (deltaY > 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
          if (deltaY < 0 && node.scrollTop > 1) return true;
        }
        node = node.parentElement;
      }
      return false;
    };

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

    const acquireInstantScrollBehavior = () => {
      if (prevScrollBehavior === null) {
        prevScrollBehavior = root.style.scrollBehavior;
        root.style.scrollBehavior = "auto";
      }
    };

    const releaseScrollBehavior = () => {
      if (prevScrollBehavior !== null) {
        root.style.scrollBehavior = prevScrollBehavior;
        prevScrollBehavior = null;
      }
    };

    const writeScrollY = (y) => {
      const maxScrollY = Math.max(0, root.scrollHeight - window.innerHeight);
      const clamped = Math.max(0, Math.min(maxScrollY, y));
      const rounded = Math.round(clamped);
      currentY = clamped;
      if (rounded !== lastWrittenY || Math.abs(window.scrollY - rounded) >= 1) {
        acquireInstantScrollBehavior();
        lastWrittenY = rounded;
        window.scrollTo({ top: rounded, left: 0, behavior: "instant" });
      }
    };

    const stopMotion = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      mode = "idle";
      currentVelocity = 0;
      lastTickAt = 0;
      snapStartTime = null;
      releaseScrollBehavior();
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

    const syncSnapState = (premeasuredGeom = null) => {
      if (mode === "snap") return;
      delete root.dataset.collectionSnap;
      if (!isWideSnapEnabled()) {
        activeSnapIdx = -1;
        settledSnapIdx = -1;
        for (const item of getItems()) delete item.dataset.snapState;
        return;
      }
      const geom = premeasuredGeom || measureSnapGeometry();
      if (!geom) return;
      const y = mode === "free" ? currentY : window.scrollY;
      const nearest = nearestSnapIndex(geom.targets, y);
      applySnapStates(nearest);
      if (mode === "idle" && nearest >= 0 && Math.abs(y - geom.targets[nearest]) <= 24) {
        settledSnapIdx = nearest;
      } else if (y < geom.targets[0] - 24 || y > geom.targets[geom.targets.length - 1] + 24) {
        settledSnapIdx = -1;
      }
    };

    const tick = (now) => {
      rafId = 0;
      const dt = lastTickAt ? Math.min(0.05, Math.max(0.001, (now - lastTickAt) / 1000)) : 1 / 60;
      lastTickAt = now;

      if (mode === "snap") {
        if (snapStartTime === null) {
          snapStartTime = now - 16;
        }
        const progress = Math.min(1, Math.max(0, (now - snapStartTime) / snapDurationMs));
        const eased = snapEasing === "out"
          ? 1 - Math.pow(1 - progress, 3)
          : (progress < 0.5
              ? 4 * progress * progress * progress
              : 1 - Math.pow(-2 * progress + 2, 3) / 2);
        const nextY = progress < 1
          ? snapStartY + (snapTargetY - snapStartY) * eased
          : snapTargetY;
        currentVelocity = (nextY - currentY) / dt;
        writeScrollY(nextY);
        if (progress < 1) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          freeTargetY = snapTargetY;
          stopMotion();
          syncSnapState();
        }
        return;
      }

      if (mode === "free") {
        const geom = measureSnapGeometry();
        if (geom && geom.targets.length > 0) {
          const first = geom.targets[0];
          const last = geom.targets[geom.targets.length - 1];
          const brakeMargin = Math.min(geom.availHeight * 0.22, 180);

          if (freeTargetY > currentY && currentY < first - 12 && freeTargetY >= first - brakeMargin) {
            const dist = Math.abs(first - currentY);
            const speed = Math.abs(currentVelocity);
            const velocityDuration = speed > 120 ? (3000 * dist) / speed : (240 + dist * 0.42);
            const durationMs = Math.round(Math.max(260, Math.min(540, velocityDuration)));
            settledSnapIdx = 0;
            applySnapStates(0);
            gate.commit(performance.now(), 100, "item", durationMs);
            startSnapGlide(first, { durationMs, easing: "out" });
            return;
          }

          if (freeTargetY < currentY && currentY > last + 12 && freeTargetY <= last + brakeMargin) {
            const dist = Math.abs(currentY - last);
            const speed = Math.abs(currentVelocity);
            const velocityDuration = speed > 120 ? (3000 * dist) / speed : (240 + dist * 0.42);
            const durationMs = Math.round(Math.max(260, Math.min(540, velocityDuration)));
            settledSnapIdx = geom.targets.length - 1;
            applySnapStates(geom.targets.length - 1);
            gate.commit(performance.now(), -100, "item", durationMs);
            startSnapGlide(last, { durationMs, easing: "out" });
            return;
          }
        }

        const diff = freeTargetY - currentY;
        if (Math.abs(diff) < 0.5) {
          writeScrollY(freeTargetY);
          stopMotion();
          syncSnapState(geom);
          return;
        }
        const alpha = 1 - Math.exp(-15 * dt);
        const stepY = diff * alpha;
        currentVelocity = stepY / dt;
        writeScrollY(currentY + stepY);
        syncSnapState(geom);
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const startSnapGlide = (targetY, { durationMs = 640, easing = "in-out" } = {}) => {
      const maxScrollY = Math.max(0, root.scrollHeight - window.innerHeight);
      const clampedTarget = Math.max(0, Math.min(maxScrollY, Math.round(targetY)));
      if (mode === "idle") {
        currentY = window.scrollY;
        lastWrittenY = Math.round(currentY);
      }
      if (Math.abs(clampedTarget - currentY) < 1) {
        stopMotion();
        writeScrollY(clampedTarget);
        releaseScrollBehavior();
        freeTargetY = clampedTarget;
        syncSnapState();
        return;
      }

      snapStartY = currentY;
      snapTargetY = clampedTarget;
      snapStartTime = null;
      snapDurationMs = Math.max(160, durationMs);
      snapEasing = easing;
      freeTargetY = clampedTarget;
      mode = "snap";
      acquireInstantScrollBehavior();
      if (!rafId) {
        lastTickAt = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const startFreeScroll = (nextTargetY) => {
      const maxScrollY = Math.max(0, root.scrollHeight - window.innerHeight);
      if (mode === "idle") {
        currentY = window.scrollY;
        lastWrittenY = Math.round(currentY);
      }
      freeTargetY = Math.max(0, Math.min(maxScrollY, nextTargetY));
      if (Math.abs(freeTargetY - currentY) < 0.5) {
        if (mode !== "idle") stopMotion();
        return;
      }
      mode = "free";
      acquireInstantScrollBehavior();
      if (!rafId) {
        lastTickAt = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const schedulePointerReleaseSettle = (delayMs = 120) => {
      window.clearTimeout(settleTimer);
      if (!isWideSnapEnabled() || mode !== "idle" || isPointerActive || !deviceEnv.hoverCapable) return;
      settleTimer = window.setTimeout(() => {
        if (!isWideSnapEnabled() || mode !== "idle" || isPointerActive) return;
        const geom = measureSnapGeometry();
        if (!geom) return;
        const y = window.scrollY;
        const first = geom.targets[0];
        const last = geom.targets[geom.targets.length - 1];
        if (y < first - 16 || y > last + 16) return;
        const idx = nearestSnapIndex(geom.targets, y);
        const targetY = geom.targets[idx];
        if (Math.abs(y - targetY) > 6) {
          settledSnapIdx = idx;
          applySnapStates(idx);
          startSnapGlide(targetY, { durationMs: 360, easing: "out" });
        }
      }, delayMs);
    };

    const onWheel = (event) => {
      if (!isWideSnapEnabled() || event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      if (document.body.style.overflow === "hidden" || document.querySelector(".lightbox")) return;

      const deltaY = normalizeWheelDeltaY(event.deltaY, event.deltaMode, window.innerHeight);
      if (deltaY === 0) return;
      if (hasScrollableAncestor(event.target, deltaY)) return;

      event.preventDefault();
      window.clearTimeout(settleTimer);

      const now = performance.now();

      if (mode === "snap") {
        if (Math.abs(deltaY) >= 4) gate.evaluate(now, deltaY);
        return;
      }

      if (Math.abs(deltaY) < 4) {
        if (gate.isLocked(now)) return;
        const geom = measureSnapGeometry();
        if (!geom) return;
        const y = mode === "free" ? currentY : window.scrollY;
        if (y < geom.targets[0] - 12 || y > geom.targets[geom.targets.length - 1] + 12) {
          const isReversing = mode === "free" && (
            (deltaY > 0 && freeTargetY < y) || (deltaY < 0 && freeTargetY > y)
          );
          const base = (mode === "free" && !isReversing) ? freeTargetY : y;
          startFreeScroll(base + deltaY);
        }
        return;
      }

      const gateState = gate.evaluate(now, deltaY);
      if (gateState === "absorb") {
        return;
      }

      const geom = measureSnapGeometry();
      if (!geom) return;

      const y = mode === "free" ? currentY : window.scrollY;
      const isReversing = mode === "free" && (
        (deltaY > 0 && freeTargetY < y) || (deltaY < 0 && freeTargetY > y)
      );
      const baseFreeTarget = (mode === "free" && !isReversing) ? freeTargetY : y;
      const nextFreeTarget = Math.max(0, Math.min(geom.maxScrollY, baseFreeTarget + deltaY));

      const step = resolveCollectionWheelStep({
        scrollY: y,
        projectedScrollY: nextFreeTarget,
        deltaY,
        ...geom,
      });

      if (!step) {
        const first = geom.targets[0];
        const last = geom.targets[geom.targets.length - 1];
        let clampedFree = nextFreeTarget;
        if (y < first - 12 && deltaY > 0) {
          clampedFree = Math.min(clampedFree, first - 16);
        } else if (y > last + 12 && deltaY < 0) {
          clampedFree = Math.max(clampedFree, last + 16);
        }
        settledSnapIdx = -1;
        startFreeScroll(clampedFree);
        return;
      }

      if (step.mode === "item" && step.index >= 0) {
        settledSnapIdx = step.index;
        applySnapStates(step.index);
      } else {
        settledSnapIdx = -1;
      }

      const isBoundaryEntry = step.mode === "item"
        && (y < geom.targets[0] - 12 || y > geom.targets[geom.targets.length - 1] + 12);

      if (isBoundaryEntry) {
        const dist = Math.abs(step.targetScrollY - y);
        const speed = Math.abs(currentVelocity);
        const velocityDuration = speed > 120 ? (3000 * dist) / speed : (260 + dist * 0.42);
        const durationMs = Math.round(Math.max(280, Math.min(540, velocityDuration)));
        gate.commit(now, deltaY, "item", durationMs);
        startSnapGlide(step.targetScrollY, { durationMs, easing: "out" });
      } else if (step.mode === "exit-top" || step.mode === "exit-bottom") {
        const dist = Math.abs(step.targetScrollY - y);
        const durationMs = Math.round(Math.max(460, Math.min(640, 380 + dist * 0.3)));
        gate.commit(now, deltaY, step.mode, durationMs);
        startSnapGlide(step.targetScrollY, { durationMs, easing: "in-out" });
      } else {
        const durationMs = 640;
        gate.commit(now, deltaY, "item", durationMs);
        startSnapGlide(step.targetScrollY, { durationMs, easing: "in-out" });
      }
    };

    const onPointerStart = () => {
      isPointerActive = true;
      pointerDownScrollY = window.scrollY;
      window.clearTimeout(settleTimer);
      if (mode !== "idle") {
        stopMotion();
        gate.reset();
        currentY = window.scrollY;
        lastWrittenY = Math.round(currentY);
        freeTargetY = currentY;
        syncSnapState();
      }
    };

    const onPointerEnd = () => {
      if (!isPointerActive) return;
      isPointerActive = false;
      currentY = window.scrollY;
      lastWrittenY = Math.round(currentY);
      freeTargetY = currentY;
      if (Math.abs(currentY - pointerDownScrollY) > 2) {
        schedulePointerReleaseSettle(120);
      }
    };

    const onManualInterrupt = () => {
      window.clearTimeout(settleTimer);
      if (mode !== "idle") {
        stopMotion();
        gate.reset();
        currentY = window.scrollY;
        lastWrittenY = Math.round(currentY);
        freeTargetY = currentY;
        syncSnapState();
      }
    };

    const onScroll = () => {
      if (mode !== "idle") return;
      currentY = window.scrollY;
      lastWrittenY = Math.round(currentY);
      freeTargetY = currentY;
      syncSnapState();
    };

    const alignAfterLayoutShift = () => {
      if (disposed || isPointerActive || !isWideSnapEnabled()) {
        syncSnapState();
        return;
      }
      const geom = measureSnapGeometry();
      if (!geom) return;
      if (mode === "snap") {
        if (settledSnapIdx >= 0 && settledSnapIdx < geom.targets.length) {
          snapTargetY = geom.targets[settledSnapIdx];
          freeTargetY = snapTargetY;
        }
        return;
      }
      if (mode !== "idle") {
        syncSnapState(geom);
        return;
      }
      window.clearTimeout(settleTimer);
      if (settledSnapIdx >= 0 && settledSnapIdx < geom.targets.length) {
        const targetY = geom.targets[settledSnapIdx];
        if (Math.abs(window.scrollY - targetY) >= 2) {
          writeScrollY(targetY);
          releaseScrollBehavior();
          freeTargetY = targetY;
        }
        applySnapStates(settledSnapIdx);
      } else {
        currentY = window.scrollY;
        lastWrittenY = Math.round(currentY);
        freeTargetY = currentY;
        syncSnapState(geom);
      }
    };

    snapControllerRef.current = {
      onLanguageChange() {
        alignAfterLayoutShift();
        document.fonts?.ready?.then(() => {
          if (!disposed) alignAfterLayoutShift();
        });
      },
    };

    const unsubscribeEnv = subscribeDeviceEnvironment((nextEnv) => {
      deviceEnv = nextEnv;
      if (!nextEnv.hoverCapable) {
        window.clearTimeout(settleTimer);
        stopMotion();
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
    window.addEventListener("blur", onPointerEnd, { passive: true });
    window.addEventListener("touchstart", onPointerStart, { passive: true });
    window.addEventListener("touchend", onPointerEnd, { passive: true });
    window.addEventListener("keydown", onManualInterrupt, { passive: true });
    reduceMq.addEventListener?.("change", syncSnapState);

    return () => {
      disposed = true;
      snapControllerRef.current = null;
      window.clearTimeout(settleTimer);
      stopMotion();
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
      window.removeEventListener("blur", onPointerEnd);
      window.removeEventListener("touchstart", onPointerStart);
      window.removeEventListener("touchend", onPointerEnd);
      window.removeEventListener("keydown", onManualInterrupt);
      reduceMq.removeEventListener?.("change", syncSnapState);
    };
  }, [collections.length]);

  useLayoutEffect(() => {
    if (prevLanguageRef.current === language) return;
    prevLanguageRef.current = language;
    snapControllerRef.current?.onLanguageChange();
  }, [language]);

  return (
    <section ref={sectionRef} className="collection-overview" id="collections" aria-labelledby="collections-title">
      <SectionIntro
        label={`COLLECTIONS / ${language === "zh" ? "摄影分类" : "写真分類"}`}
        title={language === "zh" ? "从一组影像开始" : "ひとつのまとまりから"}
        english="SELECTED PHOTOGRAPHIC COLLECTIONS"
        description={language === "zh" ? "每个分类收录一段独立的观看路径。选择其一，沿着章节与影像逐步展开。" : "各分類には、それぞれ異なる視線の流れが収められている。ひとつを選び、章と写真を順に辿る。"}
        mascot={<FooterMascot language={language} variant="section" />}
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
                  <div className="collection-overview__ink-stage cover-drafting-frame" data-weather-surface="top">
                    <CoverDraftingCorners />
                    <a
                      className="collection-overview__ink-link"
                      href={collectionHref(collection)}
                      aria-label={`${entryCueLabel}：${collectionTitle}${collection.titleEn ? ` (${collection.titleEn})` : ""} · ${collection.photoIds.length} PHOTOGRAPHS`}
                    >
                      <InkBloomStage
                        src={fullImage(cover?.src || "")}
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
                    <div className="collection-overview__image cover-drafting-frame" data-weather-surface="top">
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
                      <dl data-weather-surface="top">
                        <div><dt>UPDATED</dt><dd>{updatedDate}</dd></div>
                        <div><dt>VOLUME</dt><dd>{collection.photoIds.length} PHOTOGRAPHS</dd></div>
                      </dl>
                      <a className="text-link collection-overview__cue" data-weather-surface="bottom" href={collectionHref(collection)}>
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
