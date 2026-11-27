import { useEffect, useRef } from "react";
import { SpeakerHigh } from "@phosphor-icons/react";
import { createInteractionAudio } from "../../../../public/interaction-audio.js";
import { normalizeSoundVolumes } from "../../../../shared/interaction-sound-settings.js";
import { useStudioLanguage } from "../../core/index.js";
import { StudioCard } from "../../layout/index.js";

const soundControls = [
  { key: "click", gesture: "select", label: ["点击声", "クリック音"], audition: ["试听", "試聴"] },
  { key: "shutter", gesture: "open", label: ["快门声", "シャッター音"], audition: ["试听", "試聴"] },
  { key: "friction", gesture: "sweep", label: ["擦划声", "ページ遷移音"], audition: ["试听", "試聴"] },
];

export function InteractionSoundSettings({ volumes, legacyVolume, onChange }) {
  const { ui } = useStudioLanguage();
  const audioRef = useRef(null);
  const levels = normalizeSoundVolumes(volumes, legacyVolume);
  const { click, shutter, friction } = levels;

  useEffect(() => { audioRef.current?.setVolumes({ click, shutter, friction }); }, [click, shutter, friction]);
  useEffect(() => {
    const stop = () => audioRef.current?.stop();
    const stopWhenHidden = () => { if (document.visibilityState === "hidden") stop(); };
    document.addEventListener("visibilitychange", stopWhenHidden);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", stopWhenHidden);
      window.removeEventListener("pagehide", stop);
      audioRef.current?.destroy();
      audioRef.current = null;
    };
  }, []);

  const audition = (name) => {
    if (!audioRef.current) audioRef.current = createInteractionAudio({ volumes: levels });
    audioRef.current.setVolumes(levels);
    audioRef.current.play(name, { replace: true });
  };

  return (
    <StudioCard title={ui("交互音效", "操作効果音")} description={ui("50% 为原有音量", "50% が基準音量")}>
      <div className="studio-range-grid studio-range-grid--stacked">
        {soundControls.map((control) => {
          const percentage = Math.round(levels[control.key] * 100);
          return (
            <div className="studio-sound-control" key={control.key}>
              <label className="studio-range">
                <span>{ui(...control.label)} <b>{percentage}%</b></span>
                <input
                  type="range"
                  aria-label={ui(...control.label)}
                  aria-valuetext={`${percentage}%`}
                  min="0"
                  max="100"
                  step="1"
                  value={percentage}
                  onChange={(event) => onChange({ ...levels, [control.key]: Number(event.target.value) / 100 })}
                />
              </label>
              <button
                className="studio-button studio-button--ghost studio-sound-audition"
                type="button"
                disabled={percentage === 0}
                onClick={() => audition(control.gesture)}
                aria-label={`${ui(...control.audition)}${ui(...control.label)}`}
              >
                <SpeakerHigh size={14} /> {ui(...control.audition)}
              </button>
            </div>
          );
        })}
      </div>
    </StudioCard>
  );
}
