import { useEffect, useRef } from "react";
import { GearSix } from "@phosphor-icons/react";
import { SoundSwitcher } from "./SoundSwitcher.jsx";
import { ThemeModeSwitcher } from "./ThemeModeSwitcher.jsx";

export function PreferenceMenu({ language, themeMode, onThemeModeChange, soundEnabled, onSoundToggle, soundLabels }) {
  const menuRef = useRef(null);
  const menuLabel = language === "ja" ? "サイト設定" : "网站设置";

  useEffect(() => {
    const closeOnOutsidePointer = (event) => {
      if (!menuRef.current?.contains(event.target)) menuRef.current && (menuRef.current.open = false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== "Escape" || !menuRef.current?.open) return;
      menuRef.current.open = false;
      menuRef.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  return (
    <details className="preference-menu" ref={menuRef}>
      <summary aria-label={menuLabel} title={menuLabel} data-ui-sound="select">
        <GearSix size={17} weight="thin" aria-hidden="true" />
        <span>{menuLabel}</span>
      </summary>
      <div className="preference-menu__panel">
        <ThemeModeSwitcher mode={themeMode} onChange={onThemeModeChange} language={language} />
        <SoundSwitcher enabled={soundEnabled} onToggle={onSoundToggle} labels={soundLabels} language={language} />
      </div>
    </details>
  );
}
