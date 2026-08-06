import { createPublicPhotoNumberMap } from "../content-model";

export function normalizeThemeMode(value, fallback = "light") {
  return value === "dark" || value === "light" ? value : fallback;
}



export const clone = (value) => structuredClone(value);



export function studioPublicNumberMap(content) {
  const publishedCollections = (content.collections || [])
    .filter((collection) => collection.status !== "draft" && (collection.exhibits || []).length > 0);
  return createPublicPhotoNumberMap(content, publishedCollections);
}



export function studioPublicNumberLabel(publicNumber) {
  return publicNumber || "—";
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
