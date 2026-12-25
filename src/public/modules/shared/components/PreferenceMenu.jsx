import { useCallback, useEffect, useRef, useState } from "react";
import { GearSix, X } from "@phosphor-icons/react";
import {
  PUBLIC_THEME_HINT_SEEN_STORAGE_KEY,
  readStoredValue,
  writeStoredValue,
} from "../../../../shared/preferences.js";
import { ClickEffectSwitcher } from "./ClickEffectSwitcher.jsx";
import { CursorTrailSwitcher } from "./CursorTrailSwitcher.jsx";
import { SeasonEffectSwitcher } from "./SeasonEffectSwitcher.jsx";
import { SoundSwitcher } from "./SoundSwitcher.jsx";
import { ThemeModeSwitcher } from "./ThemeModeSwitcher.jsx";

const THEME_HINT_ENTER_DELAY_MS = 1500;
const THEME_HINT_VISIBLE_DURATION_MS = 8000;
const THEME_HINT_EXIT_DURATION_MS = 260;

const THEME_HINT_COPY = {
  zh: {
    title: "试试看改变主题？",
    subtitle: "在这里进行站点设置",
    close: "关闭提示",
  },
  ja: {
    title: "テーマを変えてみませんか？",
    subtitle: "ここでサイト設定ができます",
    close: "ヒントを閉じる",
  },
};

export function PreferenceMenu({
  language,
  themeMode,
  onThemeModeChange,
  soundEnabled,
  onSoundToggle,
  soundLabels,
  clickEffectEnabled,
  onClickEffectToggle,
  cursorTrailEnabled,
  onCursorTrailToggle,
  seasonEffectMode = "off",
  seasonLastCustomEffect = "snow",
  seasonDisabled = false,
  onSeasonEffectChange,
  hintBlocked = false,
}) {
  const menuRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [hintPhase, setHintPhase] = useState(() => (
    readStoredValue(PUBLIC_THEME_HINT_SEEN_STORAGE_KEY, "") === "1" ? "done" : "idle"
  ));
  const menuLabel = language === "ja" ? "サイト設定" : "网站设置";
  const hintCopy = THEME_HINT_COPY[language === "ja" ? "ja" : "zh"];

  const markThemeHintSeen = useCallback(() => {
    writeStoredValue(PUBLIC_THEME_HINT_SEEN_STORAGE_KEY, "1");
  }, []);

  const dismissThemeHint = useCallback((immediate = false) => {
    markThemeHintSeen();
    setHintPhase((current) => {
      if (current === "done") return "done";
      if (immediate || current === "idle") return "done";
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      return reducedMotion ? "done" : "closing";
    });
  }, [markThemeHintSeen]);

  const closeMenu = () => {
    if (!open || closing) return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) {
      setOpen(false);
      setClosing(false);
      return;
    }
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 250);
  };

  useEffect(() => {
    if (!hintBlocked) return;
    if (hintPhase === "visible" || hintPhase === "closing") {
      setHintPhase("done");
    }
  }, [hintBlocked, hintPhase]);

  useEffect(() => {
    if (hintPhase !== "idle" || hintBlocked || open) return undefined;
    const timer = window.setTimeout(() => {
      markThemeHintSeen();
      setHintPhase("visible");
    }, THEME_HINT_ENTER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [hintBlocked, hintPhase, markThemeHintSeen, open]);

  useEffect(() => {
    if (hintPhase !== "visible") return undefined;
    const timer = window.setTimeout(() => {
      dismissThemeHint(false);
    }, THEME_HINT_VISIBLE_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [dismissThemeHint, hintPhase]);

  useEffect(() => {
    if (hintPhase !== "closing") return undefined;
    const timer = window.setTimeout(() => {
      setHintPhase("done");
    }, THEME_HINT_EXIT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [hintPhase]);

  useEffect(() => {
    const closeOnOutsidePointer = (event) => {
      if (!menuRef.current?.contains(event.target)) closeMenu();
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      if (open) {
        closeMenu();
        menuRef.current?.querySelector("summary")?.focus();
      } else if (hintPhase === "visible") {
        dismissThemeHint(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
      window.clearTimeout(closeTimerRef.current);
    };
  }, [open, closing, hintPhase, dismissThemeHint]);

  const openMenu = () => {
    window.clearTimeout(closeTimerRef.current);
    setClosing(false);
    setOpen(true);
    dismissThemeHint(true);
  };

  const toggleMenu = (event) => {
    event.preventDefault();
    if (open && !closing) closeMenu();
    else openMenu();
  };

  const showHint = !open && (hintPhase === "visible" || hintPhase === "closing");

  return (
    <>
      <details className={`preference-menu${closing ? " is-closing" : ""}`} ref={menuRef} open={open}>
        <summary aria-label={menuLabel} title={menuLabel} data-ui-sound="select" aria-expanded={open && !closing} onClick={toggleMenu}>
          <GearSix size={17} weight="thin" aria-hidden="true" />
          <span>{menuLabel}</span>
        </summary>
        <div className="preference-menu__panel">
          <ThemeModeSwitcher mode={themeMode} onChange={onThemeModeChange} language={language} />
          <SoundSwitcher enabled={soundEnabled} onToggle={onSoundToggle} labels={soundLabels} language={language} />
          <ClickEffectSwitcher enabled={clickEffectEnabled} onToggle={onClickEffectToggle} language={language} />
          {typeof onCursorTrailToggle === "function" && (
            <CursorTrailSwitcher enabled={cursorTrailEnabled} onToggle={onCursorTrailToggle} language={language} />
          )}
          {typeof onSeasonEffectChange === "function" && (
            <SeasonEffectSwitcher
              mode={seasonEffectMode}
              lastCustomEffect={seasonLastCustomEffect}
              disabled={seasonDisabled}
              onChange={onSeasonEffectChange}
              language={language}
            />
          )}
        </div>
      </details>
      {showHint && (
        <div
          className={`preference-menu__hint${hintPhase === "closing" ? " is-closing" : ""}`}
          style={{ "--hint-duration": `${THEME_HINT_VISIBLE_DURATION_MS}ms` }}
          role="status"
          aria-live="polite"
        >
          <span className="preference-menu__hint-stem" aria-hidden="true" />
          <span className="preference-menu__hint-progress" aria-hidden="true">
            <span className="preference-menu__hint-progress-fill" />
          </span>
          <div className="preference-menu__hint-body">
            <div className="preference-menu__hint-copy">
              <p className="preference-menu__hint-text">{hintCopy.title}</p>
              <p className="preference-menu__hint-sub">{hintCopy.subtitle}</p>
            </div>
            <button
              type="button"
              className="preference-menu__hint-close"
              aria-label={hintCopy.close}
              title={hintCopy.close}
              data-ui-sound="select"
              onClick={() => dismissThemeHint(false)}
            >
              <X size={13} weight="regular" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
