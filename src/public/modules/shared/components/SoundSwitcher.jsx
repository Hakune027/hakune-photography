import { SpeakerSimpleHigh, SpeakerSimpleSlash } from "@phosphor-icons/react";

export function SoundSwitcher({ enabled, onToggle, labels }) {
  const label = enabled ? labels.disable : labels.enable;
  return (
    <button type="button" className="sound-switcher" data-ui-sound="none"
      aria-label={label} aria-pressed={enabled} title={label} onClick={onToggle}>
      {enabled ? <SpeakerSimpleHigh size={15} weight="thin" /> : <SpeakerSimpleSlash size={15} weight="thin" />}
    </button>
  );
}
