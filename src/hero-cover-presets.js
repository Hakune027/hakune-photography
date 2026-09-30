export const DEFAULT_HERO_COVER_PRESET = "editorial";

export const HERO_COVER_PRESET_IDS = Object.freeze([
  "editorial",
  "reverse",
  "centered",
  "immersive",
  "poster",
]);

const heroCoverPresetIds = new Set(HERO_COVER_PRESET_IDS);

export function isHeroCoverPreset(value) {
  return heroCoverPresetIds.has(value);
}

export function normalizeHeroCoverPreset(value) {
  return isHeroCoverPreset(value) ? value : DEFAULT_HERO_COVER_PRESET;
}
