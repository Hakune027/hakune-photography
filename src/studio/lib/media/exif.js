

export const inputDate = (timestamp) => {
  const value = new Date(timestamp);
  return [value.getDate(), value.getMonth() + 1, value.getFullYear()].map((item, index) => index < 2 ? String(item).padStart(2, "0") : item).join(".");
};



export function photoShapeFromSize(width, height) {
  const ratio = Number(width) / Number(height);
  if (!Number.isFinite(ratio) || ratio <= 0) return "square";
  if (ratio >= 1.7) return "wide";
  if (ratio > 1.15) return "landscape";
  if (ratio < 0.86) return "portrait";
  return "square";
}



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
    shape: photoShapeFromSize(bitmap.width, bitmap.height),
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
      // The decoded bitmap is authoritative. Some phone editors preserve the
      // camera's pre-crop EXIF dimensions, which misclassifies panoramic files.
      dimensions: fallback.dimensions,
      latitude,
      longitude,
    };
  } catch {
    return fallback;
  }
}
