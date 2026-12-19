import { resolveRelatedGroupLayout } from "../../../../shared/layouts/exhibit-layout.js";
import { buildExhibitStoryBlocks } from "../../../photo-utils.js";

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

export function buildCollectionDisplayModel(collection, photoMap) {
  const cover = photoMap.get(collection?.coverPhotoId) || photoMap.get(collection?.photoIds?.[0]) || null;
  const storyPhotoIds = [];
  const rawExhibits = (collection?.exhibits || []).map((exhibit) => {
    const displayExhibit = exhibit.reverseDisplay ? {
      ...exhibit,
      works: [...(exhibit.works || [])].reverse(),
      photoGroups: (exhibit.photoGroups || []).map((group) => ({ ...group, photoIds: [...(group.photoIds || [])].reverse() })),
    } : exhibit;
    const rawBlocks = buildExhibitStoryBlocks(displayExhibit);
    const hasRelatedGroups = rawBlocks.some((block) => block.type === "group");
    const blocks = rawBlocks.map((block) => {
      if (block.type === "group") {
        const model = relatedPhotoGroupModel(block.group, exhibit, photoMap);
        if (model.photoIds.length < 2) {
          return { ...block, sequenceIndices: [] };
        }
        const sequenceIndices = model.photoIds.map((photoId) => {
          const index = storyPhotoIds.length;
          storyPhotoIds.push(photoId);
          return index;
        });
        return { ...block, sequenceIndices };
      }

      if (!photoMap.has(block.workId)) {
        return { ...block, sequenceIndex: null };
      }
      const sequenceIndex = storyPhotoIds.length;
      storyPhotoIds.push(block.workId);
      return { ...block, sequenceIndex };
    });

    return {
      exhibit,
      displayExhibit,
      blocks,
      hasRelatedGroups,
    };
  });

  const coverInStory = Boolean(cover && storyPhotoIds.includes(cover.id));
  const chapterOffset = cover && !coverInStory ? 1 : 0;
  const exhibits = chapterOffset
    ? rawExhibits.map((entry) => ({
      ...entry,
      blocks: entry.blocks.map((block) => {
        if (block.type === "group") {
          return {
            ...block,
            sequenceIndices: block.sequenceIndices.map((index) => index + chapterOffset),
          };
        }
        return {
          ...block,
          sequenceIndex: block.sequenceIndex === null ? null : block.sequenceIndex + chapterOffset,
        };
      }),
    }))
    : rawExhibits;

  const chapterLightboxPhotoIds = cover && !coverInStory
    ? [cover.id, ...storyPhotoIds]
    : storyPhotoIds;
  const coverLightboxPhotoIds = cover
    ? [cover.id, ...storyPhotoIds.filter((id) => id !== cover.id)]
    : storyPhotoIds;

  return {
    cover,
    exhibits,
    storyPhotoIds,
    chapterLightboxPhotoIds,
    coverLightboxPhotoIds,
  };
}
