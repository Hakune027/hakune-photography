const HERO_COVER_PRESETS = new Set(["editorial", "reverse", "centered", "immersive", "poster"]);

export function resolveHeroCoverPreset(value) {
  return HERO_COVER_PRESETS.has(value) ? value : "editorial";
}
