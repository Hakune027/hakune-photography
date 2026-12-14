import { Fragment, useEffect, useRef } from "react";
import { ArrowDownRight } from "@phosphor-icons/react";
import { normalizeWashiInkMode } from "../../../../shared/layouts/collection-entry-style.js";
import { getDeviceEnvironment, subscribeDeviceEnvironment } from "../../../../shared/device-environment.js";
import { CoverDraftingCorners, DeferredImage } from "../../shared/index.js";

function splitTitleLines(raw) {
  return String(raw || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function WashiVeilStage({
  href,
  ariaLabel,
  language = "zh",
  title = "",
  titleEn = "",
  verse = "",
  photoCount = 0,
  backSrc = "",
  backAlt = "",
  frontSrc = "",
  frontAlt = "",
  inkMode = "auto",
  entryCueLabel = "",
  loading = "lazy",
}) {
  const stageRef = useRef(null);
  const backRef = useRef(null);
  const calligraphyRef = useRef(null);
  const frontRef = useRef(null);

  const normalizedInkMode = normalizeWashiInkMode(inkMode);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof window === "undefined") return undefined;

    const reduceMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let deviceEnv = getDeviceEnvironment();
    let rafId = 0;

    const ctrl = {
      targetX: 0,
      targetY: 0,
      bx: 0,
      by: 0,
      cx: 0,
      cy: 0,
      fx: 0,
      fy: 0,
      active: false,
    };

    const resetTransforms = () => {
      if (backRef.current) backRef.current.style.transform = "";
      if (calligraphyRef.current) calligraphyRef.current.style.transform = "";
      if (frontRef.current) frontRef.current.style.transform = "";
    };

    const tick = () => {
      rafId = 0;
      if (!ctrl.active) return;

      const pScale = reduceMq.matches || !deviceEnv.hoverCapable ? 0 : 1;
      const dbx = ctrl.targetX * -3.6 * pScale - ctrl.bx;
      const dby = ctrl.targetY * -2.8 * pScale - ctrl.by;
      const dcx = ctrl.targetX * 2.6 * pScale - ctrl.cx;
      const dcy = ctrl.targetY * 2.0 * pScale - ctrl.cy;
      const dfx = ctrl.targetX * 6.4 * pScale - ctrl.fx;
      const dfy = ctrl.targetY * 4.8 * pScale - ctrl.fy;

      ctrl.bx += dbx * 0.055;
      ctrl.by += dby * 0.055;
      ctrl.cx += dcx * 0.068;
      ctrl.cy += dcy * 0.068;
      ctrl.fx += dfx * 0.062;
      ctrl.fy += dfy * 0.062;

      if (backRef.current) {
        backRef.current.style.transform = `translate3d(${ctrl.bx.toFixed(2)}px, ${ctrl.by.toFixed(2)}px, 0)`;
      }
      if (calligraphyRef.current) {
        calligraphyRef.current.style.transform = `translate3d(${ctrl.cx.toFixed(2)}px, ${ctrl.cy.toFixed(2)}px, 0)`;
      }
      if (frontRef.current) {
        frontRef.current.style.transform = `translate3d(${ctrl.fx.toFixed(2)}px, ${ctrl.fy.toFixed(2)}px, 0)`;
      }

      const maxDelta = Math.max(
        Math.abs(dbx),
        Math.abs(dby),
        Math.abs(dcx),
        Math.abs(dcy),
        Math.abs(dfx),
        Math.abs(dfy),
      );

      if (maxDelta > 0.04) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctrl.active = false;
        if (ctrl.targetX === 0 && ctrl.targetY === 0) resetTransforms();
      }
    };

    const ensureLoop = () => {
      if (!rafId) rafId = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (event) => {
      if (event.pointerType !== "mouse" || reduceMq.matches || !deviceEnv.hoverCapable) return;
      const r = stage.getBoundingClientRect();
      ctrl.targetX = ((event.clientX - r.left) / (r.width || 1) - 0.5) * 2;
      ctrl.targetY = ((event.clientY - r.top) / (r.height || 1) - 0.5) * 2;
      ctrl.active = true;
      ensureLoop();
    };

    const onPointerLeave = () => {
      ctrl.targetX = 0;
      ctrl.targetY = 0;
      ctrl.active = true;
      ensureLoop();
    };

    const unsubscribeEnv = subscribeDeviceEnvironment((nextEnv) => {
      deviceEnv = nextEnv;
      if (!nextEnv.hoverCapable) {
        ctrl.targetX = 0;
        ctrl.targetY = 0;
        ctrl.active = false;
        resetTransforms();
      }
    });

    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", onPointerLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      unsubscribeEnv();
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      resetTransforms();
    };
  }, []);

  const titleLines = splitTitleLines(title);
  const metaLabel = photoCount > 0 ? `${photoCount} PHOTOGRAPHS` : "";
  const textLang = language === "zh" ? "zh-CN" : "ja";

  return (
    <a
      className="washi-veil-stage"
      data-ink-mode={normalizedInkMode}
      href={href}
      aria-label={ariaLabel}
      ref={stageRef}
    >
      <div className="washi-veil__back-wrap cover-drafting-frame" data-weather-surface="top" ref={backRef}>
        <CoverDraftingCorners />
        <div className="washi-veil__back-media">
          {backSrc && (
            <DeferredImage
              src={backSrc}
              alt={backAlt}
              loading={loading}
            />
          )}
        </div>
        <div className="washi-veil__tissue" aria-hidden="true" />
        <div className="washi-veil__paper-melt" aria-hidden="true" />
      </div>

      <div className="washi-veil__calligraphy" ref={calligraphyRef}>
        <span className="washi-veil__thread" aria-hidden="true" />
        <div className="washi-veil__calligraphy-body">
          <h3 className="washi-veil__title" lang={textLang}>
            {titleLines.map((line, idx) => (
              <Fragment key={`${line}-${idx}`}>
                {idx > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </h3>
          {verse && (
            <p className="washi-veil__verse" lang={textLang}>
              {verse}
            </p>
          )}
          {(titleEn || metaLabel) && (
            <div className="washi-veil__sub">
              {titleEn && <span className="washi-veil__en">{titleEn}</span>}
              {metaLabel && <span className="washi-veil__meta">{metaLabel}</span>}
            </div>
          )}
        </div>
      </div>

      <div className="washi-veil__front" ref={frontRef}>
        <div className="washi-veil__front-inner" data-weather-surface="top">
          {frontSrc && (
            <DeferredImage
              src={frontSrc}
              alt={frontAlt}
              loading={loading}
            />
          )}
        </div>
      </div>

      <div className="washi-veil__cue-area">
        <span className="washi-veil__cue" data-weather-surface="bottom">
          <span>{entryCueLabel}</span>
          <ArrowDownRight size={15} weight="thin" aria-hidden="true" />
        </span>
      </div>
    </a>
  );
}
