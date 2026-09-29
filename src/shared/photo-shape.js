export const PHOTO_SHAPE_THRESHOLDS = Object.freeze({
  portraitMax: 0.86,
  landscapeMin: 1.15,
  wideMin: 1.7,
});

export function photoShapeFromSize(width, height) {
  const ratio = Number(width) / Number(height);
  if (!Number.isFinite(ratio) || ratio <= 0) return "square";
  if (ratio >= PHOTO_SHAPE_THRESHOLDS.wideMin) return "wide";
  if (ratio > PHOTO_SHAPE_THRESHOLDS.landscapeMin) return "landscape";
  if (ratio < PHOTO_SHAPE_THRESHOLDS.portraitMax) return "portrait";
  return "square";
}
