export function createImageCanvas(width, height, { alpha = true, errorMessage = "浏览器无法创建图片画布" } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d", { alpha });
  if (!context) throw new Error(errorMessage);
  return { canvas, context };
}

export async function withImageBitmap(file, operation) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    return await operation(bitmap);
  } finally {
    bitmap.close();
  }
}

export function scaledBitmapSize(bitmap, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  return {
    width: Math.max(1, Math.round(bitmap.width * scale)),
    height: Math.max(1, Math.round(bitmap.height * scale)),
  };
}

export async function canvasDataUrl(bitmap, maxSide, quality) {
  const size = scaledBitmapSize(bitmap, maxSide);
  const { canvas, context } = createImageCanvas(size.width, size.height, { alpha: false });
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return {
    data: canvas.toDataURL("image/webp", quality),
    width: canvas.width,
    height: canvas.height,
  };
}
