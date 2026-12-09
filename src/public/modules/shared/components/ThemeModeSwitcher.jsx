import { CircleHalf, Moon, SunDim } from "@phosphor-icons/react";
import { PreferenceSegmentedControl } from "./PreferenceSegmentedControl.jsx";

export function ThemeModeSwitcher({ mode, onChange, language, allowAuto = false }) {
  const isJa = language === "ja";
  const label = isJa ? "表示モード" : "显示模式";
  const displayMode = allowAuto ? mode : (mode === "dark" ? "dark" : "light");
  const options = [
    ...(allowAuto
      ? [{ value: "auto", icon: <CircleHalf size={13} weight={displayMode === "auto" ? "fill" : "regular"} aria-hidden="true" />, label: <em>{isJa ? "自動" : "自动"}</em> }]
      : []),
    { value: "light", icon: <SunDim size={13} weight={displayMode === "light" ? "fill" : "regular"} aria-hidden="true" />, label: <em>{isJa ? "ライト" : "浅色"}</em> },
    { value: "dark", icon: <Moon size={13} weight={displayMode === "dark" ? "fill" : "regular"} aria-hidden="true" />, label: <em>{isJa ? "ダーク" : "暗色"}</em> },
  ];
  return (
    <PreferenceSegmentedControl
      ariaLabel={label}
      className={allowAuto ? "theme-switcher theme-switcher--with-auto" : "theme-switcher"}
      label="THEME"
      value={displayMode}
      onChange={onChange}
      options={options}
    />
  );
}
