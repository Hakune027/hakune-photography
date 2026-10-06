import { useEffect, useRef } from "react";
import { createInteractionAudio } from "../../../../public/interaction-audio.js";
import { normalizeSoundVolumes } from "../../../../shared/interaction-sound-settings.js";
import { useStudioLanguage } from "../../core/index.js";
import { StudioCard } from "../../layout/index.js";

const soundControls = [
  { key: "click", gesture: "select", label: ["点击声", "クリック音"], audition: ["试听点击声", "クリックを試聴"] },
  { key: "shutter", gesture: "open", label: ["快门声", "シャッター音"], audition: ["试听快门声", "シャッターを試聴"] },
  { key: "friction", gesture: "sweep", label: ["擦划声", "ページ遷移音"], audition: ["试听擦划声", "ページ遷移を試聴"] },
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
    <StudioCard eyebrow="SOUND" title={ui("交互音效", "操作効果音")} description={ui("分别调整点击、快门和擦划声。50% 为原有音量，保存后应用到网站。", "クリック・シャッター・ページ遷移を個別に調整します。50% が従来の音量で、保存後にサイトへ反映されます。")}>
      <div className="studio-range-grid studio-range-grid--stacked">
        {soundControls.map((control) => {
          const percentage = Math.round(levels[control.key] * 100);
          return (
            <div className="studio-sound-control" key={control.key}>
              <label className="studio-range">
                <span>{ui(...control.label)} <b>{percentage}%</b></span>
                <input type="range" aria-label={ui(...control.label)} aria-valuetext={`${percentage}%`} min="0" max="100" step="1" value={percentage} onChange={(event) => onChange({ ...levels, [control.key]: Number(event.target.value) / 100 })} />
              </label>
              <div className="studio-sound-actions">
                <button className="studio-button studio-button--secondary" type="button" disabled={percentage === 0} onClick={() => audition(control.gesture)}>{ui(...control.audition)}</button>
              </div>
            </div>
          );
        })}
      </div>
    </StudioCard>
  );
}
