import { canvasDataUrl, withImageBitmap } from "./canvas.js";
import { readPhotoFileMetadata } from "./exif.js";

export function readPhotoMetadataFromFile(file) {
  return withImageBitmap(file, (bitmap) => readPhotoFileMetadata(file, bitmap));
}

export function prepareStudioPhotoFile(file, {
  displayMaxSide = 2400,
  displayQuality = 0.88,
  thumbnailMaxSide = 520,
  thumbnailQuality = 0.8,
} = {}) {
  return withImageBitmap(file, async (bitmap) => {
    const metadata = await readPhotoFileMetadata(file, bitmap);
    const display = await canvasDataUrl(bitmap, displayMaxSide, displayQuality);
    const thumbnail = await canvasDataUrl(bitmap, thumbnailMaxSide, thumbnailQuality);
    return { metadata, display, thumbnail };
  });
}
