import { inputDate } from "../../lib/media/index.js";

export const PHOTO_METADATA_KEYS = ["capturedAt", "camera", "focal35", "focal", "aperture", "shutter", "iso", "dimensions", "shape", "latitude", "longitude"];

// Asset IDs belong to uploaded files; they must never replace the photo record ID.
export function photoReplacementPatch(file, prepared, stored) {
  const metadata = prepared.metadata;
  const patch = { src: stored.src, thumbSrc: stored.thumbSrc, date: metadata.date || inputDate(file.lastModified) };
  for (const key of PHOTO_METADATA_KEYS) {
    patch[key] = metadata[key] ?? "";
  }
  return patch;
}
