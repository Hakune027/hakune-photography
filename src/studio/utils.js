import { createPublicPhotoNumberMap } from "../content-model.js";

export const clone = (value) => structuredClone(value);

export function createDefaultExhibit(id = `chapter-${Date.now()}`) {
  return {
    id,
    type: "auto",
    ja: "新しい章",
    zh: "新的章节",
    en: "NEW CHAPTER",
    works: [],
    mark: "square",
    noteJa: "",
    noteZh: "",
    noteEn: "",
  };
}

export function reorderById(list, sourceId, targetId) {
  if (!Array.isArray(list) || !sourceId || !targetId || sourceId === targetId) return false;
  const sourceIndex = list.findIndex((item) => item.id === sourceId);
  const targetIndex = list.findIndex((item) => item.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return false;
  const [moved] = list.splice(sourceIndex, 1);
  list.splice(targetIndex, 0, moved);
  return true;
}



export function studioPublicNumberMap(content) {
  const publishedCollections = (content.collections || [])
    .filter((collection) => collection.status !== "draft" && (collection.exhibits || []).length > 0);
  return createPublicPhotoNumberMap(content, publishedCollections);
}



export function studioPublicNumberLabel(publicNumber) {
  return publicNumber || "—";
}



function normalizeSearchNumber(value) {
  const raw = String(value || "").trim();
  if (!/^\d+$/.test(raw)) return raw;
  return raw.replace(/^0+(?=\d)/, "");
}



function exactNumberQuery(query) {
  const internalMatch = query.match(/^#\s*(\d+)$/)
    || query.match(/^(?:索引|index|id)\s*[:：]?\s*(\d+)$/i);
  if (internalMatch) return { type: "internal", number: normalizeSearchNumber(internalMatch[1]) };

  const publicMatch = query.match(/^(?:公开|公開|public)\s*[:：]?\s*(\d+)$/i);
  if (publicMatch) return { type: "public", number: normalizeSearchNumber(publicMatch[1]) };

  return null;
}



function numberedSearchTerms(value) {
  const raw = String(value || "").trim();
  if (!raw) return [];

  return [...new Set([raw, normalizeSearchNumber(raw)])];
}



export function photoMatchesLibraryQuery(photo, publicNumber, input) {
  const query = String(input || "").trim().toLocaleLowerCase();
  if (!query) return true;

  const exactNumber = exactNumberQuery(query);
  if (exactNumber?.type === "internal") {
    return normalizeSearchNumber(photo.id) === exactNumber.number;
  }
  if (exactNumber?.type === "public") {
    return normalizeSearchNumber(publicNumber) === exactNumber.number;
  }

  const values = [
    ...numberedSearchTerms(photo.id),
    ...numberedSearchTerms(publicNumber),
    photo.ja,
    photo.zh,
    photo.en,
    photo.descriptionJa,
    photo.descriptionZh,
    photo.descriptionEn,
    photo.locationZh,
    photo.locationJa,
    photo.locationEn,
    photo.date,
    ...(photo.tags || []),
  ];

  return values.some((value) => String(value || "").toLocaleLowerCase().includes(query));
}



export function chapterKey(collectionId, exhibitId) {
  return `${collectionId}::${exhibitId}`;
}



export function parseChapterKey(value) {
  const separator = value.indexOf("::");
  if (separator < 0) return { collectionId: "", exhibitId: "" };
  return { collectionId: value.slice(0, separator), exhibitId: value.slice(separator + 2) };
}



export function parsePhotoDate(value = "") {
  const [day, month, year] = String(value).split(".").map(Number);
  return year && month && day ? new Date(year, month - 1, day).getTime() : 0;
}
