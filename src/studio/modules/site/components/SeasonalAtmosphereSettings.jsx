import {
  DEFAULT_SEASONAL_ATMOSPHERE,
  normalizeSeasonalAtmosphere,
  resolveSolarTermSeason,
} from "../../../../shared/seasonal-atmosphere-settings.js";
import { useStudioLanguage } from "../../core/index.js";
import { StudioCard } from "../../layout/index.js";

export function SeasonalAtmosphereSettings({ settings, onChange }) {
  const { ui } = useStudioLanguage();
  const current = normalizeSeasonalAtmosphere(settings);
  const solar = resolveSolarTermSeason();

  const update = (key, value) => onChange({ ...current, [key]: value });
  const isDefault = current.intensity === DEFAULT_SEASONAL_ATMOSPHERE.intensity
    && current.wind === DEFAULT_SEASONAL_ATMOSPHERE.wind
    && current.maxSnowHeight === DEFAULT_SEASONAL_ATMOSPHERE.maxSnowHeight
    && current.brushEnabled === DEFAULT_SEASONAL_ATMOSPHERE.brushEnabled
    && current.chapterOverride === DEFAULT_SEASONAL_ATMOSPHERE.chapterOverride;

  return (
    <StudioCard
      title={ui("季候氛围参数", "季節演出パラメーター")}
      description={ui(
        `公开站默认关闭，访客可在右上角设置开启。当前节气：${solar.termZh}（${solar.seasonZh}）`,
        `公開サイトでは既定オフ。現在の節気：${solar.termJa}（${solar.seasonJa}）`,
      )}
      action={!isDefault ? (
        <button
          className="studio-text-button"
          type="button"
          onClick={() => onChange({ ...DEFAULT_SEASONAL_ATMOSPHERE })}
        >
          {ui("恢复默认", "既定に戻す")}
        </button>
      ) : null}
    >
      <div className="studio-range-grid studio-range-grid--stacked">
        <label className="studio-range">
          <span>{ui("粒子强度", "粒子密度")} <b>{Math.round(current.intensity * 100)}%</b></span>
          <input
            type="range"
            min="0.2"
            max="1.6"
            step="0.05"
            value={current.intensity}
            onChange={(event) => update("intensity", Number(event.target.value))}
          />
        </label>

        <label className="studio-range">
          <span>{ui("风力方向与强度", "風向き・風速")} <b>{current.wind > 0 ? `+${current.wind.toFixed(2)}` : current.wind.toFixed(2)}</b></span>
          <input
            type="range"
            min="-1.2"
            max="1.2"
            step="0.05"
            value={current.wind}
            onChange={(event) => update("wind", Number(event.target.value))}
          />
        </label>

        <label className="studio-range">
          <span>{ui("积雪最大厚度", "積雪の最大厚み")} <b>{current.maxSnowHeight} px</b></span>
          <input
            type="range"
            min="6"
            max="26"
            step="1"
            value={current.maxSnowHeight}
            onChange={(event) => update("maxSnowHeight", Number(event.target.value))}
          />
        </label>
      </div>

      <div className="studio-heading-action-group" style={{ marginTop: "14px", flexWrap: "wrap" }}>
        <button
          className={`studio-button studio-button--ghost ${current.brushEnabled ? "is-active" : ""}`}
          type="button"
          aria-pressed={current.brushEnabled}
          onClick={() => update("brushEnabled", !current.brushEnabled)}
        >
          {current.brushEnabled
            ? ui("鼠标扫雪 / 拂花：已开启", "カーソル掃雪：オン")
            : ui("鼠标扫雪 / 拂花：已关闭", "カーソル掃雪：オフ")}
        </button>

        <button
          className={`studio-button studio-button--ghost ${current.chapterOverride ? "is-active" : ""}`}
          type="button"
          aria-pressed={current.chapterOverride}
          onClick={() => update("chapterOverride", !current.chapterOverride)}
        >
          {current.chapterOverride
            ? ui("章节特殊天气覆盖：已开启", "章別天候の上書き：オン")
            : ui("章节特殊天气覆盖：已关闭", "章別天候の上書き：オフ")}
        </button>
      </div>
    </StudioCard>
  );
}
