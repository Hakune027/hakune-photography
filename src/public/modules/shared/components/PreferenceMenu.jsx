import { useEffect, useRef, useState } from "react";
import { GearSix } from "@phosphor-icons/react";
import { ClickEffectSwitcher } from "./ClickEffectSwitcher.jsx";
import { CursorTrailSwitcher } from "./CursorTrailSwitcher.jsx";
import { SeasonEffectSwitcher } from "./SeasonEffectSwitcher.jsx";
import { SoundSwitcher } from "./SoundSwitcher.jsx";
import { ThemeModeSwitcher } from "./ThemeModeSwitcher.jsx";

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
}) {
  const menuRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const menuLabel = language === "ja" ? "サイト設定" : "网站设置";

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
    const closeOnOutsidePointer = (event) => {
      if (!menuRef.current?.contains(event.target)) closeMenu();
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape" || !open) return;
      closeMenu();
      menuRef.current?.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
      window.clearTimeout(closeTimerRef.current);
    };
  }, [open, closing]);

  const toggleMenu = (event) => {
    event.preventDefault();
    if (open && !closing) closeMenu();
    else {
      window.clearTimeout(closeTimerRef.current);
      setClosing(false);
      setOpen(true);
    }
  };

  return (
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
  );
}
