import { useRef } from "react";
import { CloudSun, Leaf, Prohibit } from "@phosphor-icons/react";
import {
  isSeasonalEffect,
  resolveSolarTermSeason,
  SEASONAL_EFFECT_IDS,
  SEASONAL_EFFECT_LABELS,
} from "../../../../shared/seasonal-atmosphere-settings.js";
import { PreferenceSegmentedControl } from "./PreferenceSegmentedControl.jsx";

export function SeasonEffectSwitcher({ mode = "off", lastCustomEffect = "snow", disabled = false, onChange, language = "zh" }) {
  const isJa = language === "ja";
  const groupLabel = isJa ? "季節演出" : "季候氛围";
  const topMode = disabled ? "off" : (mode === "off" ? "off" : mode === "auto" ? "auto" : "custom");
  const solar = resolveSolarTermSeason();
  const activeCustom = isSeasonalEffect(mode) ? mode : (isSeasonalEffect(lastCustomEffect) ? lastCustomEffect : "snow");
  const currentMetaText = disabled
    ? (isJa ? "雨夜テーマでは季節演出を停止中" : "雨夜主题下已停用季候氛围")
    : topMode === "auto"
      ? (isJa ? `現在：${solar.termJa}（${solar.seasonJa}）` : `当前节气：${solar.termZh}（${solar.seasonZh}）`)
      : "";
  const lastMetaTextRef = useRef(currentMetaText);
  if (currentMetaText) lastMetaTextRef.current = currentMetaText;
  const displayedMetaText = currentMetaText || lastMetaTextRef.current;
  const showMeta = Boolean(currentMetaText);
  const showPresets = !disabled && topMode === "custom";

  return (
    <div className={`season-effect-switcher${disabled ? " is-disabled" : ""}`}>
      <PreferenceSegmentedControl
        ariaLabel={groupLabel}
        className="season-effect-switcher__mode"
        disabled={disabled}
        label="SEASON"
        value={topMode}
        onChange={(nextValue) => {
          if (disabled) return;
          if (nextValue === "off") onChange("off");
          else if (nextValue === "auto") onChange("auto");
          else onChange(activeCustom);
        }}
        options={[
          {
            value: "off",
            icon: <Prohibit size={13} weight={topMode === "off" ? "fill" : "regular"} aria-hidden="true" />,
            label: isJa ? "オフ" : "关闭",
          },
          {
            value: "auto",
            icon: <Leaf size={13} weight={topMode === "auto" ? "fill" : "regular"} aria-hidden="true" />,
            label: isJa ? "節気" : "节气",
          },
          {
            value: "custom",
            icon: <CloudSun size={13} weight={topMode === "custom" ? "fill" : "regular"} aria-hidden="true" />,
            label: isJa ? "手動" : "自选",
          },
        ]}
      />

      <div className={`season-effect-switcher__slot${showMeta ? " is-open" : ""}`} aria-hidden={!showMeta}>
        <div className="season-effect-switcher__slot-inner">
          <p className="season-effect-switcher__meta">{displayedMetaText}</p>
        </div>
      </div>

      <div className={`season-effect-switcher__slot${showPresets ? " is-open" : ""}`} aria-hidden={!showPresets}>
        <div className="season-effect-switcher__slot-inner">
          <div className="season-effect-switcher__presets" role="radiogroup" aria-label={isJa ? "季節・天候プリセット" : "选择季节或天气"}>
            {SEASONAL_EFFECT_IDS.map((effectId) => {
              const selected = activeCustom === effectId;
              const label = isJa ? SEASONAL_EFFECT_LABELS[effectId].ja : SEASONAL_EFFECT_LABELS[effectId].zh;
              const fullLabel = isJa ? SEASONAL_EFFECT_LABELS[effectId].fullJa : SEASONAL_EFFECT_LABELS[effectId].fullZh;
              return (
                <button
                  key={effectId}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={fullLabel}
                  title={fullLabel}
                  data-ui-sound="select"
                  tabIndex={showPresets ? 0 : -1}
                  disabled={!showPresets}
                  className={`season-effect-switcher__pill${selected ? " is-active" : ""}`}
                  onClick={() => onChange(effectId)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
