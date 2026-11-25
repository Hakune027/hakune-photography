import { Prohibit, Sparkle } from "@phosphor-icons/react";
import { PreferenceSegmentedControl } from "./PreferenceSegmentedControl.jsx";

export function ClickEffectSwitcher({ enabled, onToggle, language = "zh" }) {
  const groupLabel = language === "ja" ? "クリック演出" : "点击动效";
  const enabledLabel = language === "ja" ? "オン" : "开启";
  const disabledLabel = language === "ja" ? "オフ" : "关闭";
  return (
    <PreferenceSegmentedControl
      ariaLabel={groupLabel}
      className="click-effect-switcher"
      label="SPARK"
      value={enabled ? "on" : "off"}
      onChange={(value) => {
        if ((value === "on") !== enabled) onToggle();
      }}
      options={[
        { value: "on", icon: <Sparkle size={13} weight={enabled ? "fill" : "regular"} aria-hidden="true" />, label: enabledLabel },
        { value: "off", icon: <Prohibit size={13} weight={!enabled ? "fill" : "regular"} aria-hidden="true" />, label: disabledLabel },
      ]}
    />
  );
}
