import { PenNib, Prohibit } from "@phosphor-icons/react";
import { PreferenceSegmentedControl } from "./PreferenceSegmentedControl.jsx";

export function CursorTrailSwitcher({ enabled, onToggle, language = "zh" }) {
  const groupLabel = language === "ja" ? "軌跡演出" : "轨迹动效";
  const enabledLabel = language === "ja" ? "オン" : "开启";
  const disabledLabel = language === "ja" ? "オフ" : "关闭";
  return (
    <PreferenceSegmentedControl
      ariaLabel={groupLabel}
      className="cursor-trail-switcher"
      label="TRAIL"
      value={enabled ? "on" : "off"}
      onChange={(value) => {
        if ((value === "on") !== enabled) onToggle();
      }}
      options={[
        { value: "on", icon: <PenNib size={13} weight={enabled ? "fill" : "regular"} aria-hidden="true" />, label: enabledLabel },
        { value: "off", icon: <Prohibit size={13} weight={!enabled ? "fill" : "regular"} aria-hidden="true" />, label: disabledLabel },
      ]}
    />
  );
}
