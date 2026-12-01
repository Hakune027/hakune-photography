import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ShareNetwork, X } from "@phosphor-icons/react";
import { copyTextToClipboard } from "../../../clipboard-utils";
import { localizedPhotoDescription, photoLocation, publicPhotoEnglishTitle, publicPhotoTitle } from "../../../photo-utils";
import { createPhotoShareUrl } from "../../../share-utils";
import { DeferredImage } from "../../shared/index.js";
import { PhotoSocialControls } from "../../social/index.js";

export function Lightbox({ index, works, archiveName, onClose, onCloseStart, onMove, language, publicNumberMap }) {
  const work = works[index];
  const touchStart = useRef(null);
  const pinchState = useRef(null);
  const dragState = useRef(null);
  const pointerStartRef = useRef(null);
  const pointerMovedRef = useRef(false);
  const viewportRef = useRef(null);
  const closeTimerRef = useRef(null);
  const shareFeedbackTimerRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const [lightboxState, setLightboxState] = useState("enter");
  const [readyWorkId, setReadyWorkId] = useState(null);
  const [socialPanelOpen, setSocialPanelOpen] = useState(false);
  const [shareFeedback, setShareFeedback] = useState("");
  const transformRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });

  const clampPan = useCallback((nextPan, nextZoom) => {
    if (nextZoom <= 1) return { x: 0, y: 0 };
    const viewport = viewportRef.current;
    const img = viewport?.querySelector("img");
    if (!viewport || !img) return nextPan;
    const viewportRect = viewport.getBoundingClientRect();
    const scaledWidth = img.offsetWidth * nextZoom;
    const scaledHeight = img.offsetHeight * nextZoom;
    const maxPanX = Math.max(0, (scaledWidth - viewportRect.width) / 2);
    const maxPanY = Math.max(0, (scaledHeight - viewportRect.height) / 2);
    return {
      x: Math.min(maxPanX, Math.max(-maxPanX, nextPan.x)),
      y: Math.min(maxPanY, Math.max(-maxPanY, nextPan.y)),
    };
  }, []);

  const applyTransform = useCallback((nextZoom, nextPan) => {
    const clampedZoom = Math.min(4, Math.max(1, nextZoom));
    const clampedPan = clampPan(nextPan, clampedZoom);
    transformRef.current = { zoom: clampedZoom, pan: clampedPan };
    setZoom(clampedZoom);
    setPan(clampedPan);
  }, [clampPan]);

  const resetZoom = useCallback(() => {
    transformRef.current = { zoom: 1, pan: { x: 0, y: 0 } };
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    setIsPinching(false);
    pinchState.current = null;
    dragState.current = null;
  }, []);

  useLayoutEffect(() => {
    resetZoom();
    setSocialPanelOpen(false);
    setShareFeedback("");
    setLightboxState("enter");
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        setLightboxState("entered");
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [work?.id, resetZoom]);

  const activeImageReady = readyWorkId === work?.id;
  const handleActiveImageReady = useCallback(() => {
    setReadyWorkId(work?.id ?? null);
  }, [work?.id]);

  useEffect(() => {
    if (!works?.length || works.length <= 1) return undefined;
    let preloaded = [];
    let cancelled = false;
    const preloadNeighbors = () => {
      if (cancelled) return;
      const neighborIndices = [
        (index + 1) % works.length,
        (index - 1 + works.length) % works.length,
      ];
      for (const neighborIndex of neighborIndices) {
        if (neighborIndex === index) continue;
        const src = works[neighborIndex]?.src;
        if (!src) continue;
        const img = new Image();
        img.decoding = "async";
        img.src = src;
        preloaded.push(img);
      }
    };
    if (activeImageReady) {
      preloadNeighbors();
      return () => {
        cancelled = true;
        preloaded = [];
      };
    }
    const fallbackTimer = window.setTimeout(preloadNeighbors, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      preloaded = [];
    };
  }, [activeImageReady, index, works]);

  useEffect(() => () => {
    window.clearTimeout(closeTimerRef.current);
    window.clearTimeout(shareFeedbackTimerRef.current);
  }, []);

  const requestClose = useCallback(() => {
    if (lightboxState === "closing") return;
    onCloseStart();
    setLightboxState("closing");
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 280);
  }, [lightboxState, onClose, onCloseStart]);

  useEffect(() => {
    document.documentElement.classList.add("lightbox-open");
    document.body.classList.add("lightbox-open");
    return () => {
      document.documentElement.classList.remove("lightbox-open");
      document.body.classList.remove("lightbox-open");
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (socialPanelOpen) {
        if (event.key === "Escape") setSocialPanelOpen(false);
        return;
      }

      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
        event.preventDefault();
      }

      if (event.key === "Escape") {
        if (zoom > 1) resetZoom();
        else requestClose();
      }
      if (event.key === "ArrowLeft" && zoom === 1) onMove(-1);
      if (event.key === "ArrowRight" && zoom === 1) onMove(1);
      if ((event.key === "0" || event.key === "Home") && zoom > 1) resetZoom();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onMove, requestClose, resetZoom, socialPanelOpen, zoom]);

  if (!work) return null;

  const publicNumber = publicNumberMap.get(work.id) || String(index + 1).padStart(2, "0");
  const displayTitle = publicPhotoTitle(work, language, publicNumber);
  const displayEnglish = publicPhotoEnglishTitle(work);
  const location = photoLocation(work, language);
  const locationName = location
    ? encodeURIComponent(location.label || (language === "zh" ? "拍摄位置" : "撮影地点"))
    : "";
  const locationHref = location
    ? `https://uri.amap.com/marker?position=${location.longitude},${location.latitude}&name=${locationName}&src=hknterminal.top&coordinate=wgs84&callnative=0`
    : "";

  const handleShare = async () => {
    const url = createPhotoShareUrl(work.id, window.location.href);
    if (!url) return;

    const shareData = {
      title: `${displayTitle} — ${archiveName}`,
      text: language === "zh" ? `来自 ${archiveName} 的摄影作品` : `${archiveName} の写真作品`,
      url,
    };

    if (typeof navigator.share === "function") {
      try {
        await navigator.share(shareData);
        setShareFeedback(language === "zh" ? "已发送" : "送信済み");
      } catch (error) {
        if (error?.name === "AbortError") return;
        const copied = await copyTextToClipboard(url);
        setShareFeedback(copied ? (language === "zh" ? "已复制" : "コピー済み") : (language === "zh" ? "复制失败" : "コピー失敗"));
      }
    } else {
      const copied = await copyTextToClipboard(url);
      setShareFeedback(copied ? (language === "zh" ? "已复制" : "コピー済み") : (language === "zh" ? "复制失败" : "コピー失敗"));
    }

    window.clearTimeout(shareFeedbackTimerRef.current);
    shareFeedbackTimerRef.current = window.setTimeout(() => setShareFeedback(""), 1800);
  };

  const touchDistance = (touches) => {
    if (!touches || touches.length < 2) return 0;
    const deltaX = touches[1].clientX - touches[0].clientX;
    const deltaY = touches[1].clientY - touches[0].clientY;
    return Math.hypot(deltaX, deltaY);
  };

  const touchMidpoint = (touches) => {
    if (!touches || touches.length < 2) return null;
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    };
  };

  const handleTouchStart = (event) => {
    if (event.touches.length >= 2) {
      pointerMovedRef.current = true;
      const distance = touchDistance(event.touches);
      const midpoint = touchMidpoint(event.touches);
      const viewportRect = viewportRef.current?.getBoundingClientRect();
      if (distance > 0 && midpoint && viewportRect) {
        const current = transformRef.current;
        pinchState.current = {
          distance,
          zoom: current.zoom,
          panX: current.pan.x,
          panY: current.pan.y,
          midpointX: midpoint.x,
          midpointY: midpoint.y,
          centerX: viewportRect.left + viewportRect.width / 2,
          centerY: viewportRect.top + viewportRect.height / 2,
        };
        setIsPinching(true);
        touchStart.current = null;
      }
      return;
    }

    if (event.touches.length === 1 && transformRef.current.zoom === 1) {
      touchStart.current = event.touches[0].clientX;
    }
  };

  const handleTouchMove = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const scrollableRegion = target?.closest(".lightbox-social__content, .lightbox__caption");
    if (event.touches.length < 2 && !scrollableRegion) event.preventDefault();

    const pinch = pinchState.current;
    if (event.touches.length < 2 || !pinch) return;
    event.preventDefault();

    const distance = touchDistance(event.touches);
    const midpoint = touchMidpoint(event.touches);
    if (!distance || !midpoint) return;

    const nextZoom = Math.min(4, Math.max(1, pinch.zoom * (distance / pinch.distance)));
    if (nextZoom <= 1) {
      applyTransform(1, { x: 0, y: 0 });
      return;
    }

    // Preserve the image point beneath the initial finger midpoint. Moving the
    // midpoint also pans naturally, so the zoom follows the fingers instead of
    // expanding around the viewport center.
    const localX = (pinch.midpointX - pinch.centerX - pinch.panX) / pinch.zoom;
    const localY = (pinch.midpointY - pinch.centerY - pinch.panY) / pinch.zoom;
    const nextPanX = midpoint.x - pinch.centerX - localX * nextZoom;
    const nextPanY = midpoint.y - pinch.centerY - localY * nextZoom;

    applyTransform(nextZoom, { x: nextPanX, y: nextPanY });
  };

  const handleTouchEnd = (event) => {
    if (pinchState.current) {
      if (event.touches.length < 2) {
        pinchState.current = null;
        setIsPinching(false);
      }
      touchStart.current = null;
      if (transformRef.current.zoom < 1.04) {
        applyTransform(1, { x: 0, y: 0 });
      }
      return;
    }

    if (transformRef.current.zoom > 1 || touchStart.current === null || !event.changedTouches.length) {
      touchStart.current = null;
      return;
    }
    const distance = event.changedTouches[0].clientX - touchStart.current;
    if (Math.abs(distance) > 48) {
      pointerMovedRef.current = true;
      onMove(distance > 0 ? -1 : 1);
    }
    touchStart.current = null;
  };

  const handleWheel = (event) => {
    event.preventDefault();
    const { zoom: currentZoom, pan: currentPan } = transformRef.current;
    let deltaY = event.deltaY;
    if (event.deltaMode === 1) deltaY *= 16;
    else if (event.deltaMode === 2) deltaY *= window.innerHeight;
    const clampedDelta = Math.max(-180, Math.min(180, deltaY));
    const factor = Math.exp(-clampedDelta * 0.0022);
    let nextZoom = Math.min(4, Math.max(1, currentZoom * factor));
    if (nextZoom < 1.02 && deltaY > 0) nextZoom = 1;

    if (nextZoom === 1) {
      applyTransform(1, { x: 0, y: 0 });
      return;
    }

    const viewportRect = viewportRef.current?.getBoundingClientRect();
    if (!viewportRect) {
      applyTransform(nextZoom, currentPan);
      return;
    }

    const cursorX = event.clientX - (viewportRect.left + viewportRect.width / 2);
    const cursorY = event.clientY - (viewportRect.top + viewportRect.height / 2);
    const ratio = nextZoom / currentZoom;
    const nextPanX = cursorX - (cursorX - currentPan.x) * ratio;
    const nextPanY = cursorY - (cursorY - currentPan.y) * ratio;
    applyTransform(nextZoom, { x: nextPanX, y: nextPanY });
  };

  const handleLightboxWheelCapture = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const scrollableRegion = target?.closest(".lightbox-social__content, .lightbox__caption");

    if (scrollableRegion) {
      const canScrollUp = scrollableRegion.scrollTop > 0;
      const canScrollDown = scrollableRegion.scrollTop + scrollableRegion.clientHeight < scrollableRegion.scrollHeight - 1;
      if ((event.deltaY < 0 && canScrollUp) || (event.deltaY > 0 && canScrollDown)) return;
    }

    event.preventDefault();
  };

  const handlePointerDown = (event) => {
    const { zoom: currentZoom, pan: currentPan } = transformRef.current;
    if (currentZoom <= 1 || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: currentPan.x,
      panY: currentPan.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event) => {
    const drag = dragState.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) pointerMovedRef.current = true;
    applyTransform(transformRef.current.zoom, {
      x: drag.panX + deltaX,
      y: drag.panY + deltaY,
    });
  };

  const stopDragging = (event) => {
    if (!dragState.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    dragState.current = null;
    setIsDragging(false);
  };

  const handleBackdropPointerDown = (event) => {
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    pointerMovedRef.current = false;
  };

  const handleBackdropPointerMove = (event) => {
    const start = pointerStartRef.current;
    if (start && (Math.abs(event.clientX - start.x) > 3 || Math.abs(event.clientY - start.y) > 3)) {
      pointerMovedRef.current = true;
    }
  };

  const handleBackdropClick = (event) => {
    if (event.button !== 0 || pointerMovedRef.current || socialPanelOpen) return;
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest("img, button, a, input, textarea, select, .lightbox-social")) return;
    // Text boxes can stretch across a grid column. Protect the actual text,
    // while allowing the empty space within those boxes to dismiss the dialog.
    const range = document.createRange();
    for (const node of target.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (event.clientX >= rect.left && event.clientX <= rect.right
          && event.clientY >= rect.top && event.clientY <= rect.bottom) return;
      }
    }
    requestClose();
  };

  return (
    <div
      className={`lightbox lightbox--${lightboxState}${zoom > 1 ? " is-zoomed" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${displayTitle} — ${displayEnglish}`}
      onClick={handleBackdropClick}
      onPointerDownCapture={handleBackdropPointerDown}
      onPointerMoveCapture={handleBackdropPointerMove}
      onWheelCapture={handleLightboxWheelCapture}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div className="lightbox__top">
        <span>{archiveName}</span>
        <span>{String(index + 1).padStart(2, "0")} / {String(works.length).padStart(2, "0")}</span>
        <div className="lightbox__top-actions">
          <PhotoSocialControls photoId={work.id} language={language} open={socialPanelOpen} onOpenChange={setSocialPanelOpen} />
          <button type="button" data-ui-sound="select" className={`lightbox__social-button${shareFeedback ? " is-active" : ""}`} onClick={handleShare} aria-label={language === "zh" ? "发送这张照片" : "この写真を送信"}>
            <ShareNetwork size={18} weight="thin" />
            <span className="visually-hidden" aria-live="polite">{shareFeedback}</span>
          </button>
          <button type="button" data-ui-sound="none" className="icon-button" onClick={requestClose} aria-label={language === "ja" ? "全画面表示を閉じる" : "关闭全屏查看"}><X size={22} weight="thin" /></button>
        </div>
      </div>
      <div className="lightbox__stage">
        <button type="button" data-ui-sound="none" className="icon-button lightbox__previous" onClick={() => onMove(-1)} aria-label={language === "ja" ? "前の写真" : "上一张作品"} disabled={zoom > 1}><ArrowLeft size={24} weight="thin" /></button>
        <div
          ref={viewportRef}
          className={`lightbox__image-viewport${isDragging || isPinching ? " is-dragging" : ""}`}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
        >
          <DeferredImage
            src={work.src}
            alt={work.alt || `${displayTitle}，${work.date}`}
            draggable="false"
            loading="eager"
            fetchPriority="high"
            shellClassName="deferred-image-shell--lightbox"
            showPlaceholder={false}
            onReady={handleActiveImageReady}
            style={{
              "--lightbox-pan-x": `${pan.x}px`,
              "--lightbox-pan-y": `${pan.y}px`,
              "--lightbox-zoom": zoom,
            }}
          />
          {zoom > 1 && (
            <span className="lightbox__zoom-status" aria-hidden="true">{Math.round(zoom * 100)}%</span>
          )}
        </div>
        <button type="button" data-ui-sound="none" className="icon-button lightbox__next" onClick={() => onMove(1)} aria-label={language === "ja" ? "次の写真" : "下一张作品"} disabled={zoom > 1}><ArrowRight size={24} weight="thin" /></button>
      </div>
      <div className="lightbox__caption has-location">
        <div className="lightbox__identity">
          <p className="lightbox__identity-title" lang={language === "zh" ? "zh-CN" : "ja"}>{displayTitle}</p>
          {displayEnglish && <p className="lightbox__identity-en">{displayEnglish}</p>}
          {localizedPhotoDescription(work, language).trim() && (
            <p className="lightbox__description" lang={language === "zh" ? "zh-CN" : "ja"}>{localizedPhotoDescription(work, language)}</p>
          )}
        </div>
        <dl className="lightbox__metadata">
          <div><dt>CAPTURE</dt><dd>{work.capturedAt || work.date}</dd></div>
          <div><dt>FOCAL LENGTH</dt><dd>{[work.focal35 && `${work.focal35} EQ.`, work.focal].filter(Boolean).join(" / ") || "—"}</dd></div>
          <div><dt>APERTURE</dt><dd>{work.aperture || "—"}</dd></div>
          <div><dt>EXPOSURE / FILE</dt><dd>{[work.shutter, work.iso, work.dimensions].filter(Boolean).join(" / ") || "—"}</dd></div>
        </dl>
        <section className="lightbox__location" aria-label={language === "zh" ? "照片拍摄坐标" : "写真の撮影座標"}>
          <div className="lightbox__location-meta">
            <span className="lightbox__location-label">LOCATION</span>
            {location ? (
              <a
                className="lightbox__location-link"
                href={locationHref}
                target="_blank"
                rel="noreferrer"
                aria-label={(language === "zh" ? "在地图中查看坐标：" : "地図で座標を見る：") + location.coordinateLabel}
              >
                {location.coordinateLabel}
              </a>
            ) : (
              <span className="lightbox__location-empty">{language === "zh" ? "无信息" : "情報なし"}</span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
