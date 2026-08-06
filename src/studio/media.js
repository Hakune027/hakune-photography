

export const inputDate = (timestamp) => {
  const value = new Date(timestamp);
  return [value.getDate(), value.getMonth() + 1, value.getFullYear()].map((item, index) => index < 2 ? String(item).padStart(2, "0") : item).join(".");
};



function trimExifText(value) {
  return String(value || "").replace(/\0+$/g, "").trim();
}



function formatExifNumber(value, maximumFractionDigits = 2) {
  if (!Number.isFinite(value)) return "";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits, useGrouping: false }).format(value);
}



function formatExifDateTime(value) {
  const match = /^(\d{4}):(\d{2}):(\d{2})(?:\s+(\d{2}):(\d{2})(?::\d{2})?)?/.exec(trimExifText(value));
  if (!match) return { date: "", capturedAt: "" };
  const [, year, month, day, hour, minute] = match;
  return {
    date: `${day}.${month}.${year}`,
    capturedAt: hour && minute ? `${day}.${month}.${year} / ${hour}:${minute}` : `${day}.${month}.${year}`,
  };
}



function formatExifShutter(rational) {
  if (!rational || !Number.isFinite(rational.value) || rational.value <= 0) return "";
  if (rational.numerator === 1 && rational.denominator > 1) return `1/${rational.denominator} s`;
  if (rational.value < 1) return `1/${Math.max(1, Math.round(1 / rational.value))} s`;
  return `${formatExifNumber(rational.value, 2)} s`;
}



function exifCoordinate(parts, reference) {
  if (!Array.isArray(parts) || parts.length < 3) return "";
  const values = parts.slice(0, 3).map((part) => Number(part?.value));
  if (values.some((value) => !Number.isFinite(value))) return "";
  let coordinate = values[0] + values[1] / 60 + values[2] / 3600;
  if (/^[SW]$/i.test(String(reference || "").trim())) coordinate *= -1;
  return Number(coordinate.toFixed(6));
}



export async function readPhotoFileMetadata(file, bitmap) {
  const fallback = {
    date: inputDate(file.lastModified),
    capturedAt: "",
    camera: "",
    focal35: "",
    focal: "",
    aperture: "",
    shutter: "",
    iso: "",
    dimensions: `${bitmap.width} × ${bitmap.height}`,
    shape: bitmap.width / bitmap.height > 1.15 ? "landscape" : bitmap.width / bitmap.height < 0.86 ? "portrait" : "square",
    latitude: "",
    longitude: "",
  };

  if (!/jpe?g/i.test(file.type) && !/\.jpe?g$/i.test(file.name)) return fallback;

  try {
    const buffer = await file.arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return fallback;

    let segmentOffset = 2;
    let tiffOffset = -1;
    while (segmentOffset + 4 <= view.byteLength) {
      if (view.getUint8(segmentOffset) !== 0xff) {
        segmentOffset += 1;
        continue;
      }
      const markerValue = view.getUint16(segmentOffset, false);
      segmentOffset += 2;
      if (markerValue === 0xffd9 || markerValue === 0xffda) break;
      if (segmentOffset + 2 > view.byteLength) break;
      const segmentLength = view.getUint16(segmentOffset, false);
      if (segmentLength < 2 || segmentOffset + segmentLength > view.byteLength) break;
      const payloadOffset = segmentOffset + 2;
      const isExif = markerValue === 0xffe1
        && payloadOffset + 6 <= view.byteLength
        && view.getUint32(payloadOffset, false) === 0x45786966
        && view.getUint16(payloadOffset + 4, false) === 0;
      if (isExif) {
        tiffOffset = payloadOffset + 6;
        break;
      }
      segmentOffset += segmentLength;
    }

    if (tiffOffset < 0 || tiffOffset + 8 > view.byteLength) return fallback;
    const endianMark = view.getUint16(tiffOffset, false);
    const littleEndian = endianMark === 0x4949;
    if (!littleEndian && endianMark !== 0x4d4d) return fallback;

    const getUint16 = (offset) => view.getUint16(offset, littleEndian);
    const getUint32 = (offset) => view.getUint32(offset, littleEndian);
    const typeSizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

    const readEntryValue = (entryOffset) => {
      if (entryOffset + 12 > view.byteLength) return null;
      const type = getUint16(entryOffset + 2);
      const count = getUint32(entryOffset + 4);
      const byteSize = (typeSizes[type] || 0) * count;
      if (!byteSize) return null;
      const valueOffset = byteSize <= 4 ? entryOffset + 8 : tiffOffset + getUint32(entryOffset + 8);
      if (valueOffset < 0 || valueOffset + byteSize > view.byteLength) return null;

      if (type === 2) {
        const bytes = new Uint8Array(buffer, valueOffset, Math.max(0, count - 1));
        return trimExifText(new TextDecoder("ascii").decode(bytes));
      }
      if (type === 3) return getUint16(valueOffset);
      if (type === 4) return getUint32(valueOffset);
      if (type === 9) return view.getInt32(valueOffset, littleEndian);
      if (type === 5 || type === 10) {
        const signed = type === 10;
        const readRational = (offset) => {
          const numerator = signed ? view.getInt32(offset, littleEndian) : getUint32(offset);
          const denominator = signed ? view.getInt32(offset + 4, littleEndian) : getUint32(offset + 4);
          return { numerator, denominator, value: denominator ? numerator / denominator : NaN };
        };
        if (count === 1) return readRational(valueOffset);
        return Array.from({ length: count }, (_, index) => readRational(valueOffset + index * 8));
      }
      return view.getUint8(valueOffset);
    };

    const readIfd = (relativeOffset) => {
      const result = new Map();
      const ifdOffset = tiffOffset + Number(relativeOffset || 0);
      if (ifdOffset < 0 || ifdOffset + 2 > view.byteLength) return result;
      const count = getUint16(ifdOffset);
      for (let index = 0; index < count; index += 1) {
        const entryOffset = ifdOffset + 2 + index * 12;
        if (entryOffset + 12 > view.byteLength) break;
        result.set(getUint16(entryOffset), readEntryValue(entryOffset));
      }
      return result;
    };

    const ifd0 = readIfd(getUint32(tiffOffset + 4));
    const exifPointer = ifd0.get(0x8769);
    const gpsPointer = ifd0.get(0x8825);
    const exif = Number.isFinite(exifPointer) ? readIfd(exifPointer) : new Map();
    const gps = Number.isFinite(gpsPointer) ? readIfd(gpsPointer) : new Map();
    const dateTime = formatExifDateTime(exif.get(0x9003) || exif.get(0x9004) || ifd0.get(0x0132));
    const make = trimExifText(ifd0.get(0x010f));
    const model = trimExifText(ifd0.get(0x0110));
    const camera = model
      ? (make && !model.toLocaleLowerCase().includes(make.toLocaleLowerCase()) ? `${make} ${model}` : model)
      : make;
    const focalValue = exif.get(0x920a);
    const apertureValue = exif.get(0x829d);
    const exposureValue = exif.get(0x829a);
    const isoValue = exif.get(0x8827);
    const focal35Value = exif.get(0xa405);
    const widthValue = exif.get(0xa002) || ifd0.get(0x0100);
    const heightValue = exif.get(0xa003) || ifd0.get(0x0101);
    const latitude = exifCoordinate(gps.get(0x0002), gps.get(0x0001));
    const longitude = exifCoordinate(gps.get(0x0004), gps.get(0x0003));

    return {
      ...fallback,
      date: dateTime.date || fallback.date,
      capturedAt: dateTime.capturedAt,
      camera,
      focal35: Number.isFinite(focal35Value) && focal35Value > 0 ? `${Math.round(focal35Value)} mm` : "",
      focal: focalValue && Number.isFinite(focalValue.value) ? `${formatExifNumber(focalValue.value, 2)} mm` : "",
      aperture: apertureValue && Number.isFinite(apertureValue.value) ? `f/${formatExifNumber(apertureValue.value, 1)}` : "",
      shutter: formatExifShutter(exposureValue),
      iso: Number.isFinite(isoValue) && isoValue > 0 ? `ISO ${isoValue}` : "",
      dimensions: Number.isFinite(widthValue) && Number.isFinite(heightValue) ? `${widthValue} × ${heightValue}` : fallback.dimensions,
      latitude,
      longitude,
    };
  } catch {
    return fallback;
  }
}



export async function canvasDataUrl(bitmap, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("浏览器无法创建图片画布");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { data: canvas.toDataURL("image/webp", quality), width: canvas.width, height: canvas.height };
}



export async function imageAssetDataUrl(file, { maxSide = 1200, outputType = "image/webp", quality = 0.9, square = false } = {}) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) throw new Error("浏览器无法创建图片画布");

    if (square) {
      const sourceScale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
      const sourceCanvas = document.createElement("canvas");
      sourceCanvas.width = Math.max(1, Math.round(bitmap.width * sourceScale));
      sourceCanvas.height = Math.max(1, Math.round(bitmap.height * sourceScale));
      const sourceContext = sourceCanvas.getContext("2d", { alpha: true });
      if (!sourceContext) throw new Error("浏览器无法读取图标画布");
      sourceContext.drawImage(bitmap, 0, 0, sourceCanvas.width, sourceCanvas.height);

      let cropX = 0;
      let cropY = 0;
      let cropWidth = sourceCanvas.width;
      let cropHeight = sourceCanvas.height;
      const pixels = sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height).data;
      let left = sourceCanvas.width;
      let top = sourceCanvas.height;
      let right = -1;
      let bottom = -1;
      for (let y = 0; y < sourceCanvas.height; y += 1) {
        for (let x = 0; x < sourceCanvas.width; x += 1) {
          if (pixels[(y * sourceCanvas.width + x) * 4 + 3] < 8) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
      if (right >= left && bottom >= top) {
        const cropPadding = Math.max(2, Math.round(Math.max(right - left + 1, bottom - top + 1) * 0.04));
        cropX = Math.max(0, left - cropPadding);
        cropY = Math.max(0, top - cropPadding);
        cropWidth = Math.min(sourceCanvas.width - cropX, right - left + 1 + cropPadding * 2);
        cropHeight = Math.min(sourceCanvas.height - cropY, bottom - top + 1 + cropPadding * 2);
      }

      canvas.width = maxSide;
      canvas.height = maxSide;
      const available = maxSide * 0.86;
      const scale = Math.min(available / cropWidth, available / cropHeight);
      const width = Math.max(1, Math.round(cropWidth * scale));
      const height = Math.max(1, Math.round(cropHeight * scale));
      context.clearRect(0, 0, maxSide, maxSide);
      context.drawImage(sourceCanvas, cropX, cropY, cropWidth, cropHeight, Math.round((maxSide - width) / 2), Math.round((maxSide - height) / 2), width, height);
    } else {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    }

    return canvas.toDataURL(outputType, quality);
  } finally {
    bitmap.close();
  }
}
