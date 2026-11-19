import { Moon, SunDim } from "@phosphor-icons/react";
import { PreferenceSegmentedControl } from "./PreferenceSegmentedControl.jsx";

export function ThemeModeSwitcher({ mode, onChange, language }) {
  const isDark = mode === "dark";
  const label = language === "zh" ? "显示模式" : "表示モード";
  return (
    <PreferenceSegmentedControl
      ariaLabel={label}
      className="theme-switcher"
      label="THEME"
      value={mode}
      onChange={onChange}
      options={[
        { value: "light", icon: <SunDim size={13} weight={!isDark ? "fill" : "regular"} aria-hidden="true" />, label: <em>{language === "zh" ? "浅色" : "ライト"}</em> },
        { value: "dark", icon: <Moon size={13} weight={isDark ? "fill" : "regular"} aria-hidden="true" />, label: <em>{language === "zh" ? "暗色" : "ダーク"}</em> },
      ]}
    />
  );
}
