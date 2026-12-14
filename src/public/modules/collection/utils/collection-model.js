import { resolveRelatedGroupLayout } from "../../../../shared/layouts/exhibit-layout.js";

export function chapterAnchorId(collectionId, exhibitId) {
  return `exhibit-anchor-${collectionId}-${exhibitId}`;
}

export function collectionWorkMaxHeight(density) {
  if (density === "air") return 54;
  if (density === "record") return 70;
  return 62;
}

export function relatedPhotoGroupModel(group, exhibit, photoMap) {
  const positions = new Map((exhibit.works || []).map((photoId, index) => [photoId, index]));
  const photoIds = (group.photoIds || [])
    .filter((photoId) => photoMap.has(photoId))
    .sort((left, right) => (positions.get(left) ?? Number.MAX_SAFE_INTEGER) - (positions.get(right) ?? Number.MAX_SAFE_INTEGER));

  return {
    layout: resolveRelatedGroupLayout(group),
    positions,
    photoIds,
  };
}
