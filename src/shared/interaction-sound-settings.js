export function normalizeSoundVolume(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(1, Math.max(0, value)) : 1;
}

export const SOUND_VOLUME_KEYS = ["click", "shutter", "friction"];

export function normalizeSoundVolumes(values, legacyVolume = 1) {
  const fallback = normalizeSoundVolume(legacyVolume) / 2;
  return Object.fromEntries(SOUND_VOLUME_KEYS.map((key) => [key,
    typeof values?.[key] === "number" && Number.isFinite(values[key])
      ? normalizeSoundVolume(values[key]) : fallback,
  ]));
}

// The existing audible level is the midpoint, leaving room above it.
export function soundVolumeGain(value) {
  return normalizeSoundVolume(value) * 2;
}
