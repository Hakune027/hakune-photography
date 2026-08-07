import { createImageCanvas, scaledBitmapSize } from "./canvas.js";

function opaqueBounds(context, width, height) {
  const pixels = context.getImageData(0, 0, width, height).data;
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (pixels[(y * width + x) * 4 + 3] < 8) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }

  if (right < left || bottom < top) return null;
  const cropPadding = Math.max(2, Math.round(Math.max(right - left + 1, bottom - top + 1) * 0.04));
  const x = Math.max(0, left - cropPadding);
  const y = Math.max(0, top - cropPadding);
  return {
    x,
    y,
    width: Math.min(width - x, right - left + 1 + cropPadding * 2),
    height: Math.min(height - y, bottom - top + 1 + cropPadding * 2),
  };
}

function drawSquareAsset(bitmap, maxSide) {
  const sourceSize = scaledBitmapSize(bitmap, 2048);
  const source = createImageCanvas(sourceSize.width, sourceSize.height, { alpha: true, errorMessage: "浏览器无法读取图标画布" });
  source.context.drawImage(bitmap, 0, 0, source.canvas.width, source.canvas.height);

  const crop = opaqueBounds(source.context, source.canvas.width, source.canvas.height) || {
    x: 0,
    y: 0,
    width: source.canvas.width,
    height: source.canvas.height,
  };
  const target = createImageCanvas(maxSide, maxSide, { alpha: true });
  const available = maxSide * 0.86;
  const scale = Math.min(available / crop.width, available / crop.height);
  const width = Math.max(1, Math.round(crop.width * scale));
  const height = Math.max(1, Math.round(crop.height * scale));

  target.context.clearRect(0, 0, maxSide, maxSide);
  target.context.drawImage(
    source.canvas,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    Math.round((maxSide - width) / 2),
    Math.round((maxSide - height) / 2),
    width,
    height,
  );
  return target.canvas;
}

function drawScaledAsset(bitmap, maxSide) {
  const size = scaledBitmapSize(bitmap, maxSide);
  const target = createImageCanvas(size.width, size.height, { alpha: true });
  target.context.clearRect(0, 0, target.canvas.width, target.canvas.height);
  target.context.drawImage(bitmap, 0, 0, target.canvas.width, target.canvas.height);
  return target.canvas;
}

export async function imageAssetDataUrl(file, {
  maxSide = 1200,
  outputType = "image/webp",
  quality = 0.9,
  square = false,
} = {}) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = square ? drawSquareAsset(bitmap, maxSide) : drawScaledAsset(bitmap, maxSide);
    return canvas.toDataURL(outputType, quality);
  } finally {
    bitmap.close();
  }
}
