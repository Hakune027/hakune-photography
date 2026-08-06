import { useLayoutEffect, useRef, useState } from "react";
import { Moon, SunDim } from "@phosphor-icons/react";
import { localizedPhotoDescription, photoDescriptionLayout, photoParameterItems } from "./photo-utils";

export function PhotoDisplayDetails({ photo, language, compact = false }) {
  const parameters = photoParameterItems(photo);
  const description = localizedPhotoDescription(photo, language).trim();
  const descriptionLayout = photoDescriptionLayout(description);
  if (!parameters.length && !description) return null;

  return (
    <div className={`photo-display-details${compact ? " photo-display-details--compact" : ""}${description ? ` photo-display-details--description-${descriptionLayout}` : ""}`}>
      {parameters.length > 0 && (
        <dl className="photo-display-details__parameters">
          {parameters.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
      {description && <p className="photo-display-details__description" lang={language === "zh" ? "zh-CN" : "ja"}>{description}</p>}
    </div>
  );
}



export function LanguageSwitcher({ language, onChange }) {
  return (
    <div className="language-switcher" role="group" aria-label="显示语言">
      <span>LANGUAGE</span>
      <button type="button" aria-pressed={language === "zh"} onClick={() => onChange("zh")}>中文</button>
      <i>/</i>
      <button type="button" aria-pressed={language === "ja"} onClick={() => onChange("ja")}>日本語</button>
    </div>
  );
}



export function ThemeModeSwitcher({ mode, onChange, language }) {
  const isDark = mode === "dark";
  const label = language === "zh" ? "显示模式" : "表示モード";
  return (
    <div className="theme-switcher" role="group" aria-label={label}>
      <span>THEME</span>
      <button type="button" aria-pressed={!isDark} onClick={() => onChange("light")}>
        <SunDim size={13} weight={!isDark ? "fill" : "regular"} />
        <em>{language === "zh" ? "浅色" : "ライト"}</em>
      </button>
      <i>/</i>
      <button type="button" aria-pressed={isDark} onClick={() => onChange("dark")}>
        <Moon size={13} weight={isDark ? "fill" : "regular"} />
        <em>{language === "zh" ? "暗色" : "ダーク"}</em>
      </button>
    </div>
  );
}



export function AmbientField() {
  return (
    <div className="ambient-field" aria-hidden="true">
      <div className="ambient-geometry ambient-geometry--circle"><span /></div>
      <div className="ambient-geometry ambient-geometry--square"><span /></div>
      <div className="ambient-geometry ambient-geometry--diamond"><span /></div>
    </div>
  );
}



export function PageTransitionWipe() {
  return (
    <div className="page-transition-wipe" aria-hidden="true">
      <span className="page-transition-wipe__line" />
    </div>
  );
}



export function SectionIntro({ label, title, english, description }) {
  return (
    <header className="section-intro reveal">
      <p className="section-label">{label}</p>
      <div>
        <h2>{title}</h2>
        {english && <span>{english}</span>}
      </div>
      {description && <p>{description}</p>}
    </header>
  );
}



export function CoverDraftingCorners() {
  return (
    <>
      <span className="cover-drafting-frame__corner cover-drafting-frame__corner--start" aria-hidden="true" />
      <span className="cover-drafting-frame__corner cover-drafting-frame__corner--end" aria-hidden="true" />
    </>
  );
}



export function DeferredImage({ src, alt = "", className = "", shellClassName = "", showPlaceholder = true, minimumPlaceholderMs = 420, ...imgProps }) {
  const imageRef = useRef(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [placeholderVisible, setPlaceholderVisible] = useState(false);

  useLayoutEffect(() => {
    const image = imageRef.current;
    let cancelled = false;
    let entranceFrame = 0;
    let entranceSettleFrame = 0;
    let entranceTimer = 0;
    let displayFrame = 0;
    let completedFrames = 0;
    let imageReady = false;
    let placeholderReady = !showPlaceholder;

    setIsLoaded(false);
    setPlaceholderVisible(false);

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
      if (showPlaceholder) {
        displayFrame = window.requestAnimationFrame(waitForDisplayedImage);
      }
    };

    if (showPlaceholder) {
      entranceFrame = window.requestAnimationFrame(() => {
        entranceSettleFrame = window.requestAnimationFrame(() => {
          if (cancelled) return;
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

    if (image.complete && image.naturalWidth > 0) {
      finalize();
    } else {
      image.addEventListener("load", finalize);
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(entranceFrame);
      window.cancelAnimationFrame(entranceSettleFrame);
      window.cancelAnimationFrame(displayFrame);
      window.clearTimeout(entranceTimer);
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
    <span className={resolvedShellClassName}>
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
