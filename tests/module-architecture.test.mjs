import test from "node:test";
import assert from "node:assert/strict";
import {
  createStudioTranslator,
  normalizeStudioLanguage,
  studioText,
} from "../src/studio/modules/core/studio-language.js";
import {
  EMPTY_PHOTO_SOCIAL_SUMMARY,
  normalizePhotoSocialSummary,
  resolvedCommentCount,
} from "../src/public/modules/social/utils/social-model.js";
import {
  normalizeCommentCounts,
  normalizeLikeStats,
} from "../src/studio/modules/social/utils/social-admin-model.js";
import {
  chapterAnchorId,
  collectionWorkMaxHeight,
  relatedPhotoGroupModel,
} from "../src/public/modules/collection/utils/collection-model.js";
import { scaledBitmapSize } from "../src/studio/lib/media/canvas.js";


test("Studio language helpers remain pure and normalize unsupported values", () => {
  assert.equal(normalizeStudioLanguage("ja"), "ja");
  assert.equal(normalizeStudioLanguage("en"), "zh");
  assert.equal(studioText("ja", "中文", "日本語"), "日本語");
  assert.equal(createStudioTranslator("zh")("保存", "保存する"), "保存");
});


test("photo social model normalizes API values without mutating the shared empty state", () => {
  assert.deepEqual(normalizePhotoSocialSummary({ likeCount: "4", commentCount: null, liked: 1 }), {
    likeCount: 4,
    commentCount: 0,
    liked: true,
  });
  assert.deepEqual(EMPTY_PHOTO_SOCIAL_SUMMARY, { likeCount: 0, commentCount: 0, liked: false });
  assert.equal(resolvedCommentCount(undefined, -2), 0);
  assert.equal(resolvedCommentCount("6", 1), 6);
});


test("Studio social dashboard models tolerate incomplete API responses", () => {
  assert.deepEqual(normalizeCommentCounts({ approved: "3" }), {
    pending: 0,
    approved: 3,
    hidden: 0,
    all: 0,
  });
  assert.deepEqual(normalizeLikeStats({ totals: { likes: "8" }, topPhotos: [{ photoId: "1" }] }), {
    totals: { likes: 8, likedPhotos: 0, likesLast7Days: 0 },
    topPhotos: [{ photoId: "1" }],
  });
});


test("collection module keeps layout and anchor calculations outside React components", () => {
  assert.equal(chapterAnchorId("night", "chapter-1"), "exhibit-anchor-night-chapter-1");
  assert.equal(collectionWorkMaxHeight("air"), 58);
  assert.equal(collectionWorkMaxHeight("record"), 66);
  assert.equal(collectionWorkMaxHeight("unknown"), 62);

  const photoMap = new Map([["a", {}], ["b", {}], ["c", {}]]);
  const model = relatedPhotoGroupModel(
    { layout: "stack", photoIds: ["c", "a", "missing"] },
    { works: ["a", "b", "c"] },
    photoMap,
  );
  assert.deepEqual(model.photoIds, ["a", "c"]);
});


test("media utilities calculate dimensions without depending on React", () => {
  assert.deepEqual(scaledBitmapSize({ width: 4000, height: 2000 }, 1000), { width: 1000, height: 500 });
  assert.deepEqual(scaledBitmapSize({ width: 640, height: 480 }, 1200), { width: 640, height: 480 });
});
