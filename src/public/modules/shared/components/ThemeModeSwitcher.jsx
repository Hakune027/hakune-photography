import { Moon, SunDim } from "@phosphor-icons/react";

export function ThemeModeSwitcher({ mode, onChange, language }) {
  const isDark = mode === "dark";
  const label = language === "zh" ? "显示模式" : "表示モード";
  return (
    <div className="theme-switcher" data-ui-sound="select" role="group" aria-label={label}>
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
