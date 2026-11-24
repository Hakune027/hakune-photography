export const DEFAULT_COLLECTION_ENTRY_STYLE = "editorial";

export const COLLECTION_ENTRY_STYLE_IDS = Object.freeze([
  "editorial",
  "ink-bloom",
]);

const collectionEntryStyleIds = new Set(COLLECTION_ENTRY_STYLE_IDS);

export function isCollectionEntryStyle(value) {
  return collectionEntryStyleIds.has(value);
}

export function normalizeCollectionEntryStyle(value) {
  return isCollectionEntryStyle(value) ? value : DEFAULT_COLLECTION_ENTRY_STYLE;
}

export const INK_BLOOM_ORIENTATIONS = Object.freeze(["vertical", "horizontal"]);
export const INK_BLOOM_POSITIONS = Object.freeze([
  "top-right",
  "top-left",
  "bottom-right",
  "bottom-left",
  "center",
]);
export const INK_BLOOM_FONTS = Object.freeze(["mincho", "serif", "cormorant", "mono"]);
export const INK_BLOOM_INK_THEMES = Object.freeze(["auto", "light", "dark"]);
export const INK_BLOOM_WATERMARK_STYLES = Object.freeze(["mincho", "outline", "italic", "mono"]);
export const INK_BLOOM_WATERMARK_POSITIONS = Object.freeze([
  "top-left",
  "mid-left",
  "bottom-left",
  "bottom-left-sub",
  "top-right",
  "bottom-right",
  "center",
]);
export const INK_BLOOM_MAX_WATERMARKS = 6;

export const INK_BLOOM_FONT_FAMILIES = Object.freeze({
  mincho: "'Shippori Mincho', 'Noto Serif JP', 'Noto Serif SC', 'Yu Mincho', serif",
  serif: "'Noto Serif SC', 'Noto Serif JP', 'Shippori Mincho', serif",
  cormorant: "'Cormorant Garamond', Georgia, 'Noto Serif SC', serif",
  mono: "'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
});

export const INK_BLOOM_PRESETS = Object.freeze({
  default: Object.freeze({
    poem: ["光と影のあいだに、", "静かな時間が流れている。"],
    poemStyle: {
      orientation: "vertical",
      position: "top-right",
      font: "mincho",
      size: 22,
      tracking: 0.38,
      gap: 22,
      inkTheme: "auto",
      offsetX: 0,
      offsetY: 0,
    },
    watermarks: [
      { text: "光 の 輪 郭", style: "mincho", pos: "top-left", visible: true },
      { text: "INK BLOOM", style: "outline", pos: "bottom-left", visible: true },
      { text: "16° Optical Refraction", style: "italic", pos: "mid-left", visible: true },
    ],
  }),
  haiku: Object.freeze({
    poem: ["朝雾漫过石阶", "风停在松针之间", "万物尚在梦中"],
    poemStyle: {
      orientation: "vertical",
      position: "top-left",
      font: "serif",
      size: 23,
      tracking: 0.42,
      gap: 24,
      inkTheme: "auto",
      offsetX: 0,
      offsetY: 0,
    },
    watermarks: [
      { text: "朝 霧 抄", style: "mincho", pos: "bottom-right", visible: true },
      { text: "STILLNESS IN MIST", style: "mono", pos: "top-right", visible: true },
    ],
  }),
  cinema: Object.freeze({
    poem: ["Between light and shadow,", "a quiet hour unfolds without sound."],
    poemStyle: {
      orientation: "horizontal",
      position: "bottom-left",
      font: "cormorant",
      size: 26,
      tracking: 0.08,
      gap: 18,
      inkTheme: "auto",
      offsetX: 0,
      offsetY: 0,
    },
    watermarks: [
      { text: "SILVER HALIDE", style: "outline", pos: "top-left", visible: true },
      { text: "Archive Study No. 04", style: "italic", pos: "bottom-right", visible: true },
    ],
  }),
  minimal: Object.freeze({
    poem: ["無題"],
    poemStyle: {
      orientation: "vertical",
      position: "center",
      font: "mincho",
      size: 28,
      tracking: 0.5,
      gap: 22,
      inkTheme: "auto",
      offsetX: 0,
      offsetY: 0,
    },
    watermarks: [
      { text: "VOID / FORM", style: "mono", pos: "top-left", visible: true },
    ],
  }),
});

const orientationSet = new Set(INK_BLOOM_ORIENTATIONS);
const positionSet = new Set(INK_BLOOM_POSITIONS);
const fontSet = new Set(INK_BLOOM_FONTS);
const inkThemeSet = new Set(INK_BLOOM_INK_THEMES);
const watermarkStyleSet = new Set(INK_BLOOM_WATERMARK_STYLES);
const watermarkPosSet = new Set(INK_BLOOM_WATERMARK_POSITIONS);

function clampNumber(value, min, max, fallback, digits = null) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  return digits === null ? Math.round(clamped) : Number(clamped.toFixed(digits));
}

export const INK_BLOOM_WATERMARK_SLOTS = Object.freeze(["title", "english", "meta"]);

function normalizeOffsetPair(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { x: 0, y: 0 };
  return {
    x: clampNumber(raw.x ?? raw.offsetX, -600, 600, 0),
    y: clampNumber(raw.y ?? raw.offsetY, -450, 450, 0),
  };
}

function normalizeWatermarkOffsets(raw) {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const result = {};
  for (const slot of INK_BLOOM_WATERMARK_SLOTS) {
    result[slot] = normalizeOffsetPair(source[slot]);
  }
  return result;
}

export function cloneInkBloomPreset(presetId = "default") {
  const source = INK_BLOOM_PRESETS[presetId] || INK_BLOOM_PRESETS.default;
  return {
    poem: [...source.poem],
    poemStyle: { ...source.poemStyle },
    syncCollectionPoem: true,
    syncCollectionWatermarks: true,
    watermarkOffsets: normalizeWatermarkOffsets(null),
    watermarks: source.watermarks.map((item) => ({ ...item, offsetX: 0, offsetY: 0 })),
  };
}

export function createDefaultInkBloomConfig() {
  return cloneInkBloomPreset("default");
}

export function buildCollectionPoemLines(collection, { language = "zh" } = {}) {
  if (!collection || typeof collection !== "object") return [];
  const raw = language === "zh"
    ? (collection.introZh || collection.introJa || "")
    : (collection.introJa || collection.introZh || "");
  return String(raw)
    .split("\n")
    .map((line) => line.replace(/\r/g, "").trim())
    .filter(Boolean);
}

export function buildCollectionWatermarks(collection, { language = "zh", updatedDate = "", photoCount, watermarkOffsets } = {}) {
  if (!collection || typeof collection !== "object") return [];
  const pick = (zhValue, jaValue, fallback = "") => {
    const primary = language === "zh" ? (zhValue || jaValue) : (jaValue || zhValue);
    return String(primary || fallback || "").replace(/\s*\n\s*/g, " ").trim();
  };

  const offsets = normalizeWatermarkOffsets(watermarkOffsets);
  const title = pick(collection.titleZh, collection.titleJa, collection.titleEn);
  const english = String(collection.titleEn || "").replace(/\s*\n\s*/g, " ").trim().toUpperCase();
  const count = Number.isFinite(photoCount)
    ? photoCount
    : (Array.isArray(collection.photoIds) ? collection.photoIds.length : 0);
  const metaParts = [];
  if (String(updatedDate || "").trim()) metaParts.push(String(updatedDate).trim());
  if (count > 0) metaParts.push(`${count} PHOTOGRAPHS`);
  const meta = metaParts.join(" · ");

  const items = [];
  if (title) {
    items.push({
      slot: "title",
      text: title,
      style: "mincho",
      pos: "top-left",
      visible: true,
      offsetX: offsets.title.x,
      offsetY: offsets.title.y,
    });
  }
  if (english) {
    items.push({
      slot: "english",
      text: english,
      style: "outline",
      pos: "bottom-left",
      visible: true,
      offsetX: offsets.english.x,
      offsetY: offsets.english.y,
    });
  }
  if (meta) {
    items.push({
      slot: "meta",
      text: meta,
      style: "mono",
      pos: "bottom-left-sub",
      visible: true,
      offsetX: offsets.meta.x,
      offsetY: offsets.meta.y,
    });
  }
  return items;
}

export function normalizeInkBloomConfig(raw) {
  const defaults = createDefaultInkBloomConfig();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return defaults;

  const poem = Array.isArray(raw.poem)
    ? raw.poem.map((line) => String(line ?? "").replace(/\r/g, "")).filter((line) => line.trim().length > 0)
    : defaults.poem;

  const rawStyle = raw.poemStyle && typeof raw.poemStyle === "object" && !Array.isArray(raw.poemStyle)
    ? raw.poemStyle
    : {};

  const poemStyle = {
    orientation: orientationSet.has(rawStyle.orientation) ? rawStyle.orientation : defaults.poemStyle.orientation,
    position: positionSet.has(rawStyle.position) ? rawStyle.position : defaults.poemStyle.position,
    font: fontSet.has(rawStyle.font) ? rawStyle.font : defaults.poemStyle.font,
    size: clampNumber(rawStyle.size, 14, 36, defaults.poemStyle.size),
    tracking: clampNumber(rawStyle.tracking, 0.04, 0.65, defaults.poemStyle.tracking, 2),
    gap: clampNumber(rawStyle.gap, 10, 48, defaults.poemStyle.gap),
    inkTheme: inkThemeSet.has(rawStyle.inkTheme) ? rawStyle.inkTheme : defaults.poemStyle.inkTheme,
    offsetX: clampNumber(rawStyle.offsetX, -500, 500, defaults.poemStyle.offsetX),
    offsetY: clampNumber(rawStyle.offsetY, -400, 400, defaults.poemStyle.offsetY),
  };

  const syncCollectionPoem = raw.syncCollectionPoem !== false;
  const syncCollectionWatermarks = raw.syncCollectionWatermarks !== false;
  const watermarkOffsets = normalizeWatermarkOffsets(raw.watermarkOffsets);

  let watermarks = defaults.watermarks;
  if (Array.isArray(raw.watermarks)) {
    watermarks = raw.watermarks
      .filter((item) => item && typeof item === "object" && !Array.isArray(item))
      .slice(0, INK_BLOOM_MAX_WATERMARKS)
      .map((item) => ({
        ...(INK_BLOOM_WATERMARK_SLOTS.includes(item.slot) ? { slot: item.slot } : {}),
        text: String(item.text ?? ""),
        style: watermarkStyleSet.has(item.style) ? item.style : "mincho",
        pos: watermarkPosSet.has(item.pos) ? item.pos : "top-left",
        visible: item.visible !== false,
        offsetX: clampNumber(item.offsetX, -600, 600, 0),
        offsetY: clampNumber(item.offsetY, -450, 450, 0),
      }));
  }

  return { poem, poemStyle, syncCollectionPoem, syncCollectionWatermarks, watermarkOffsets, watermarks };
}

export function resolveCollectionInkBloomConfig(collection, options = {}) {
  const normalized = normalizeInkBloomConfig(collection?.entryInkBloom);
  const poem = normalized.syncCollectionPoem === false
    ? normalized.poem
    : buildCollectionPoemLines(collection, options);
  const watermarks = normalized.syncCollectionWatermarks === false
    ? normalized.watermarks
    : (() => {
        const derived = buildCollectionWatermarks(collection, {
          ...options,
          watermarkOffsets: normalized.watermarkOffsets,
        });
        return derived.length ? derived : normalized.watermarks;
      })();
  return {
    ...normalized,
    poem,
    watermarks,
  };
}

export function validateInkBloomConfig(raw, label = "画集入口墨迹显影") {
  if (raw === undefined) return [];
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return [`${label}配置必须是对象`];
  }
  if (raw.poem !== undefined && !Array.isArray(raw.poem)) {
    errors.push(`${label}诗句必须是数组`);
  }
  if (raw.poemStyle !== undefined && (!raw.poemStyle || typeof raw.poemStyle !== "object" || Array.isArray(raw.poemStyle))) {
    errors.push(`${label}排版配置必须是对象`);
  }
  if (raw.watermarks !== undefined) {
    if (!Array.isArray(raw.watermarks)) {
      errors.push(`${label}水印必须是数组`);
    } else if (raw.watermarks.length > INK_BLOOM_MAX_WATERMARKS) {
      errors.push(`${label}水印最多支持 ${INK_BLOOM_MAX_WATERMARKS} 层`);
    }
  }
  return errors;
}
