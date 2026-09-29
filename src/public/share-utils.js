export const PHOTO_SHARE_QUERY_PARAM = "photo";



export function sharedPhotoIdFromSearch(searchValue = "") {
  return new URLSearchParams(String(searchValue)).get(PHOTO_SHARE_QUERY_PARAM)?.trim() || "";
}



export function createPhotoShareUrl(photoId, href) {
  const normalizedPhotoId = String(photoId ?? "").trim();
  if (!normalizedPhotoId) return "";

  const url = new URL(href);
  url.searchParams.delete("studioPreview");
  url.searchParams.set(PHOTO_SHARE_QUERY_PARAM, normalizedPhotoId);
  return url.toString();
}



export function removePhotoShareParam(href) {
  const url = new URL(href);
  url.searchParams.delete(PHOTO_SHARE_QUERY_PARAM);
  return url.toString();
}
