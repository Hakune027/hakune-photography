import { SpeakerHigh, SpeakerSlash } from "@phosphor-icons/react";
import { PreferenceSegmentedControl } from "./PreferenceSegmentedControl.jsx";

export function SoundSwitcher({ enabled, onToggle, labels, language = "zh" }) {
  const groupLabel = language === "ja" ? "操作音" : "操作音";
  const enabledLabel = language === "ja" ? "オン" : "开启";
  const disabledLabel = language === "ja" ? "オフ" : "关闭";
  return (
    <PreferenceSegmentedControl
      ariaLabel={groupLabel}
      className="sound-switcher"
      label="SOUND"
      value={enabled ? "on" : "off"}
      sound="none"
      onChange={(value) => {
        if ((value === "on") !== enabled) onToggle();
      }}
      options={[
        { value: "on", title: labels.disable, icon: <SpeakerHigh size={13} weight={enabled ? "fill" : "regular"} aria-hidden="true" />, label: enabledLabel },
        { value: "off", title: labels.enable, icon: <SpeakerSlash size={13} weight={!enabled ? "fill" : "regular"} aria-hidden="true" />, label: disabledLabel },
      ]}
    />
  );
}
