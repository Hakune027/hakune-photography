export const SEASONAL_EFFECT_IDS = ["sakura", "summer", "autumn", "snow", "rain"];

export const PUBLIC_SEASON_PREFERENCE_MODES = ["off", "auto", ...SEASONAL_EFFECT_IDS];

export const EXHIBIT_WEATHER_MODES = ["inherit", ...SEASONAL_EFFECT_IDS, "none"];

export const DEFAULT_SEASONAL_ATMOSPHERE = Object.freeze({
  intensity: 0.78,
  wind: 0.25,
  maxSnowHeight: 16,
  brushEnabled: true,
  chapterOverride: true,
});

export const SEASONAL_EFFECT_LABELS = Object.freeze({
  sakura: { zh: "春", ja: "春", fullZh: "春日 · 樱瓣与嫩叶", fullJa: "春 · 桜と若葉" },
  summer: { zh: "夏", ja: "夏", fullZh: "盛夏 · 竹叶与紫阳花", fullJa: "夏 · 竹葉と紫陽花" },
  autumn: { zh: "秋", ja: "秋", fullZh: "深秋 · 红枫与银杏", fullJa: "秋 · 紅葉と銀杏" },
  snow: { zh: "冬", ja: "冬", fullZh: "冬雪 · 3D 粉雪堆积", fullJa: "冬 · 粉雪と積雪" },
  rain: { zh: "雨", ja: "雨", fullZh: "细雨 · 湿润水波与碎珠", fullJa: "雨 · 細雨と水しぶき" },
});

export const EXHIBIT_WEATHER_LABELS = Object.freeze({
  inherit: { zh: "跟随节气（默认）", ja: "節気に連動（既定）" },
  sakura: { zh: "春 · 樱瓣 / 嫩叶", ja: "春 · 桜・若葉" },
  summer: { zh: "夏 · 竹叶 / 紫阳花", ja: "夏 · 竹葉・紫陽花" },
  autumn: { zh: "秋 · 红枫 / 银杏 / 桂花 / 苇絮", ja: "秋 · 紅葉・銀杏・金木犀" },
  snow: { zh: "冬 · 3D 粉雪堆积", ja: "冬 · 3D 粉雪と積雪" },
  rain: { zh: "雨 · 细雨与湿润水波", ja: "雨 · 細雨と湿った縁" },
  none: { zh: "本章节暂停特效", ja: "この章では一時停止" },
});

// 21 世纪二十四节气 C 常数（寿星公式，误差在 1 天内，零外部依赖）
// 顺序从每年 1 月小寒起排至 12 月冬至
const SOLAR_TERMS = [
  { nameZh: "小寒", nameJa: "小寒", month: 1, c: 5.4055, season: "snow" },
  { nameZh: "大寒", nameJa: "大寒", month: 1, c: 20.12, season: "snow" },
  { nameZh: "立春", nameJa: "立春", month: 2, c: 3.87, season: "sakura" },
  { nameZh: "雨水", nameJa: "雨水", month: 2, c: 18.73, season: "sakura" },
  { nameZh: "惊蛰", nameJa: "啓蟄", month: 3, c: 5.63, season: "sakura" },
  { nameZh: "春分", nameJa: "春分", month: 3, c: 20.646, season: "sakura" },
  { nameZh: "清明", nameJa: "清明", month: 4, c: 4.81, season: "sakura" },
  { nameZh: "谷雨", nameJa: "穀雨", month: 4, c: 20.1, season: "sakura" },
  { nameZh: "立夏", nameJa: "立夏", month: 5, c: 5.52, season: "summer" },
  { nameZh: "小满", nameJa: "小満", month: 5, c: 21.04, season: "summer" },
  { nameZh: "芒种", nameJa: "芒種", month: 6, c: 5.678, season: "summer" },
  { nameZh: "夏至", nameJa: "夏至", month: 6, c: 21.37, season: "summer" },
  { nameZh: "小暑", nameJa: "小暑", month: 7, c: 7.108, season: "summer" },
  { nameZh: "大暑", nameJa: "大暑", month: 7, c: 22.83, season: "summer" },
  { nameZh: "立秋", nameJa: "立秋", month: 8, c: 7.5, season: "autumn" },
  { nameZh: "处暑", nameJa: "処暑", month: 8, c: 23.13, season: "autumn" },
  { nameZh: "白露", nameJa: "白露", month: 9, c: 7.646, season: "autumn" },
  { nameZh: "秋分", nameJa: "秋分", month: 9, c: 23.042, season: "autumn" },
  { nameZh: "寒露", nameJa: "寒露", month: 10, c: 8.318, season: "autumn" },
  { nameZh: "霜降", nameJa: "霜降", month: 10, c: 23.438, season: "autumn" },
  { nameZh: "立冬", nameJa: "立冬", month: 11, c: 7.438, season: "snow" },
  { nameZh: "小雪", nameJa: "小雪", month: 11, c: 22.36, season: "snow" },
  { nameZh: "大雪", nameJa: "大雪", month: 12, c: 7.18, season: "snow" },
  { nameZh: "冬至", nameJa: "冬至", month: 12, c: 21.94, season: "snow" },
];

function solarTermDay(year, term) {
  const y = year % 100;
  const leapCount = Math.floor((y - 1) / 4);
  const adjustedLeap = term.month <= 2 ? Math.floor((y - 1) / 4) : Math.floor(y / 4);
  return Math.floor(y * 0.2422 + term.c) - (term.month <= 2 ? leapCount : adjustedLeap);
}

export function resolveSolarTermSeason(date = new Date()) {
  const target = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const year = target.getFullYear();
  const month = target.getMonth() + 1;
  const day = target.getDate();
  const currentOrd = month * 100 + day;

  let matched = SOLAR_TERMS[SOLAR_TERMS.length - 1];
  for (const term of SOLAR_TERMS) {
    const termOrd = term.month * 100 + solarTermDay(year, term);
    if (currentOrd >= termOrd) matched = term;
    else break;
  }

  return {
    effect: matched.season,
    termZh: matched.nameZh,
    termJa: matched.nameJa,
    seasonZh: SEASONAL_EFFECT_LABELS[matched.season].zh,
    seasonJa: SEASONAL_EFFECT_LABELS[matched.season].ja,
  };
}

function clampNumber(value, min, max, fallback, digits = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  const factor = 10 ** digits;
  return Math.round(clamped * factor) / factor;
}

export function isSeasonalEffect(value) {
  return SEASONAL_EFFECT_IDS.includes(value);
}

export function isExhibitWeather(value) {
  return EXHIBIT_WEATHER_MODES.includes(value);
}

export function normalizeExhibitWeather(value) {
  const normalized = String(value || "").trim();
  return EXHIBIT_WEATHER_MODES.includes(normalized) ? normalized : "inherit";
}

export function normalizeSeasonalAtmosphere(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    intensity: clampNumber(source.intensity, 0.2, 1.6, DEFAULT_SEASONAL_ATMOSPHERE.intensity, 2),
    wind: clampNumber(source.wind, -1.2, 1.2, DEFAULT_SEASONAL_ATMOSPHERE.wind, 2),
    maxSnowHeight: Math.round(clampNumber(source.maxSnowHeight, 6, 26, DEFAULT_SEASONAL_ATMOSPHERE.maxSnowHeight, 0)),
    brushEnabled: typeof source.brushEnabled === "boolean" ? source.brushEnabled : DEFAULT_SEASONAL_ATMOSPHERE.brushEnabled,
    chapterOverride: typeof source.chapterOverride === "boolean" ? source.chapterOverride : DEFAULT_SEASONAL_ATMOSPHERE.chapterOverride,
  };
}

export function validateSeasonalAtmosphere(value) {
  const errors = [];
  if (value === undefined) return errors;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return ["季候氛围参数必须是对象"];
  }
  if (value.intensity !== undefined && (typeof value.intensity !== "number" || !Number.isFinite(value.intensity) || value.intensity < 0.2 || value.intensity > 1.6)) {
    errors.push("季候氛围强度必须是 0.2 到 1.6 之间的数值");
  }
  if (value.wind !== undefined && (typeof value.wind !== "number" || !Number.isFinite(value.wind) || value.wind < -1.2 || value.wind > 1.2)) {
    errors.push("季候氛围风力必须是 -1.2 到 1.2 之间的数值");
  }
  if (value.maxSnowHeight !== undefined && (typeof value.maxSnowHeight !== "number" || !Number.isFinite(value.maxSnowHeight) || value.maxSnowHeight < 6 || value.maxSnowHeight > 26)) {
    errors.push("积雪最大高度必须是 6 到 26 之间的数值");
  }
  if (value.brushEnabled !== undefined && typeof value.brushEnabled !== "boolean") {
    errors.push("鼠标扫雪开关必须是布尔值");
  }
  if (value.chapterOverride !== undefined && typeof value.chapterOverride !== "boolean") {
    errors.push("章节特殊天气开关必须是布尔值");
  }
  return errors;
}
