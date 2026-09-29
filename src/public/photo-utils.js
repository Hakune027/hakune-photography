export { localizedName } from "../shared/localization.js";
import { localizedName } from "../shared/localization.js";
export function findActiveCollection(content, collections = content.collections) {
  return collections.find((collection) => collection.id === content.site.defaultCollectionId) || collections[0];
}



export function asDateTime(date = "") {
  const [day, month, year] = date.split(".");
  return year && month && day ? `${year}-${month}-${day}` : undefined;
}



export function photoTimestamp(photo) {
  const date = asDateTime(photo?.date);
  return date ? Date.parse(`${date}T00:00:00`) : 0;
}



export function latestPhotoDate(collection, photoMap) {
  return collection.photoIds
    .map((id) => photoMap.get(id)?.date)
    .filter(Boolean)
    .sort((left, right) => (asDateTime(right) || "").localeCompare(asDateTime(left) || ""))[0] || "—";
}




export function publicPhotoFileStems(photo) {
  return [photo?.src, photo?.thumbSrc]
    .map((value) => String(value || "").split(/[?#]/)[0].split("/").pop() || "")
    .map((value) => {
      try { return decodeURIComponent(value); } catch { return value; }
    })
    .map((value) => value.replace(/\.[a-z0-9]+$/i, "").trim().toLocaleLowerCase())
    .filter(Boolean);
}



export function looksLikeUnnamedPhotoTitle(value, photo) {
  const stem = String(value || "")
    .trim()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
  if (!stem) return true;

  if (publicPhotoFileStems(photo).includes(stem)) return true;
  if (stem === String(photo?.id || "").trim().toLocaleLowerCase()) return true;

  const deviceFileName = /^(?:img|dsc|dscf|dscn|pxl|mvimg|photo|image|frame|screenshot|screen[\s_-]*shot|wechat|wx[_-]*camera|mmexport|pic|snap)[\s._-]*[a-z0-9][a-z0-9\s._-]*$/i;
  const timestampOnly = /^(?:19|20)\d{6}(?:[\s._-]*\d{4,6})?(?:[\s._-]*\d+)?$/;
  const genericName = /^(?:untitled|unnamed|未命名|无标题|無題|照片|写真|图片|圖像)(?:[\s._-]*\d+)?$/i;

  return deviceFileName.test(stem) || timestampOnly.test(stem) || genericName.test(stem);
}



export function isPubliclyUnnamedPhoto(photo) {
  const titles = [photo?.ja, photo?.zh, photo?.en]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  if (!titles.length) return true;
  return titles.every((value) => looksLikeUnnamedPhotoTitle(value, photo));
}



export function publicPhotoTitle(photo, language, publicNumber) {
  if (!isPubliclyUnnamedPhoto(photo)) return localizedName(photo, language);
  return publicNumber;
}



export function publicPhotoEnglishTitle(photo) {
  const english = String(photo?.en || "").trim();
  if (!isPubliclyUnnamedPhoto(photo) && english && !looksLikeUnnamedPhotoTitle(english, photo)) return english;
  return "";
}



export function localizedField(item, base, language) {
  if (!item) return "";
  return language === "zh"
    ? item[`${base}Zh`] || item[`${base}Ja`] || item[base] || ""
    : item[`${base}Ja`] || item[base] || item[`${base}Zh`] || "";
}



export function localizedPhotoDescription(photo, language) {
  if (!photo) return "";
  return language === "zh"
    ? photo.descriptionZh || photo.descriptionJa || photo.descriptionEn || ""
    : photo.descriptionJa || photo.descriptionZh || photo.descriptionEn || "";
}



export function localizedAboutLabel(site, language) {
  if (language !== "zh") return "ABOUT / 紹介";

  const raw = String(site?.aboutLabelZh || site?.aboutLabel || "").trim();
  if (!raw) return "ABOUT / 关于";
  if (raw.includes("/") && /关于/.test(raw) && /ABOUT/i.test(raw)) return raw;
  if (/^ABOUT$/i.test(raw)) return "ABOUT / 关于";
  if (raw === "关于") return "ABOUT / 关于";
  if (/ABOUT/i.test(raw) && !/关于/.test(raw)) return `${raw} / 关于`;
  if (/关于/.test(raw) && !/ABOUT/i.test(raw)) return `ABOUT / ${raw}`;
  return raw;
}



export function numericCoordinate(value, minimum, maximum) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) return null;
  return number;
}



export function photoLocation(photo, language) {
  if (!photo) return null;
  const latitude = numericCoordinate(photo.latitude ?? photo.gpsLatitude, -90, 90);
  const longitude = numericCoordinate(photo.longitude ?? photo.gpsLongitude, -180, 180);
  if (latitude === null || longitude === null) return null;
  if (latitude === 0 && longitude === 0) return null;

  const label = language === "zh"
    ? photo.locationZh || photo.locationJa || photo.location || ""
    : photo.locationJa || photo.locationZh || photo.location || "";
  const coordinateLabel = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  return { latitude, longitude, label: String(label || "").trim(), coordinateLabel };
}



export function photoDescriptionLayout(description) {
  const normalized = String(description || "").trim();
  if (!normalized) return "none";

  const visibleCharacters = Array.from(normalized.replace(/\s+/g, "")).length;
  const explicitLines = normalized.split(/\r?\n/).filter((line) => line.trim()).length;
  const weightedLength = visibleCharacters + Math.max(0, explicitLines - 1) * 12;

  if (weightedLength <= 28) return "short";
  if (weightedLength <= 74) return "medium";
  return "long";
}



export function photoParameterItems(photo) {
  if (!photo) return [];
  return [
    ["FOCAL", photo.focal35],
    ["APERTURE", photo.aperture],
    ["SHUTTER", photo.shutter],
    ["ISO", photo.iso],
  ].filter(([, value]) => Boolean(value));
}



export function photoIntrinsicSize(photo) {
  const match = String(photo?.dimensions || "").match(/(\d+)\s*[×xX]\s*(\d+)/);
  if (match) {
    const width = Number.parseInt(match[1], 10);
    const height = Number.parseInt(match[2], 10);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) return { width, height };
  }

  const fallbackByShape = {
    landscape: { width: 4, height: 3 },
    wide: { width: 16, height: 9 },
    square: { width: 1, height: 1 },
    portrait: { width: 4, height: 5 },
  };
  return fallbackByShape[photo?.shape] || fallbackByShape.portrait;
}



export function photoFeatureId(photo) {
  const photoId = String(photo?.id || "").trim() || "photo";
  const features = photo?.shape === "wide" ? ["wide"] : [];
  return [photoId, ...features].join("--");
}



export function buildExhibitStoryBlocks(exhibit) {
  const groups = (exhibit.photoGroups || []).filter((group) => Array.isArray(group.photoIds) && group.photoIds.length >= 2);
  const groupByPhotoId = new Map();
  groups.forEach((group, groupIndex) => {
    group.photoIds.forEach((photoId) => groupByPhotoId.set(photoId, { group, groupIndex }));
  });

  const renderedGroups = new Set();
  const blocks = [];

  (exhibit.works || []).forEach((workId, position) => {
    const grouped = groupByPhotoId.get(workId);
    if (grouped) {
      if (renderedGroups.has(grouped.group.id)) return;
      renderedGroups.add(grouped.group.id);
      blocks.push({ type: "group", ...grouped, position });
      return;
    }
    blocks.push({ type: "photo", workId, position });
  });

  return blocks;
}
