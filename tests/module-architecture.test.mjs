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
  optimisticLikeSummary,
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
import { photoShapeFromSize } from "../src/studio/lib/media/exif.js";
import { photoMatchesLibraryQuery } from "../src/studio/utils.js";
import { photoReplacementPatch } from "../src/studio/modules/photos/photo-replacement.js";
import { photoFeatureId } from "../src/public/photo-utils.js";
import { archivePhotoMatchesQuery } from "../src/public/modules/archive/archive-search.js";
import {
  createPhotoShareUrl,
  removePhotoShareParam,
  sharedPhotoIdFromSearch,
} from "../src/public/share-utils.js";
import {
  easeOutExpo,
  stepSpringPoint,
} from "../src/public/modules/shared/utils/cursor-trail-math.js";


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
  assert.deepEqual(optimisticLikeSummary({ likeCount: 2, commentCount: 1, liked: false }), {
    likeCount: 3,
    commentCount: 1,
    liked: true,
  });
  assert.deepEqual(optimisticLikeSummary({ likeCount: 0, commentCount: 1, liked: true }), {
    likeCount: 0,
    commentCount: 1,
    liked: false,
  });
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
  assert.equal(collectionWorkMaxHeight("air"), 54);
  assert.equal(collectionWorkMaxHeight("record"), 70);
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

test("photo replacement updates file metadata while retaining the record identity and editorial content", () => {
  const original = { id: "07", publicNumber: 42, zh: "保留标题", tags: ["东京"], importedAt: "2026-01-01", camera: "Old camera", latitude: 35, longitude: 139 };
  const before = structuredClone(original);
  const patch = photoReplacementPatch({ lastModified: 0 }, {
    metadata: { date: "06.10.2026", shape: "portrait", dimensions: "1000 × 1500", camera: "New camera" },
  }, { id: "99", src: "/photos/studio/99.webp", thumbSrc: "/photos/studio/thumbs/99.webp" });
  const replaced = { ...original, ...patch };
  assert.deepEqual(original, before);
  for (const key of ["id", "publicNumber", "zh", "tags", "importedAt"]) assert.deepEqual(replaced[key], original[key]);
  assert.equal(replaced.src, "/photos/studio/99.webp");
  assert.equal(replaced.thumbSrc, "/photos/studio/thumbs/99.webp");
  assert.equal(replaced.camera, "New camera");
  assert.equal(replaced.date, "06.10.2026");
  assert.equal(replaced.shape, "portrait");
  assert.equal(replaced.latitude, "");
  assert.equal(replaced.longitude, "");
  assert.equal(replaced.iso, "");
});


test("wide photos expose one stable id feature for every public layout", () => {
  assert.equal(photoShapeFromSize(2126, 917), "wide");
  assert.equal(photoShapeFromSize(4096, 3072), "landscape");
  assert.equal(photoFeatureId({ id: "127", shape: "wide" }), "127--wide");
  assert.equal(photoFeatureId({ id: "126", shape: "landscape" }), "126");
  assert.equal(photoFeatureId({ id: "125", dimensions: "4096 × 1767", shape: "landscape" }), "125");
});


test("photo library search recognizes internal indexes and public numbers", () => {
  const photo = {
    id: "007",
    zh: "雨后的站台",
    ja: "雨上がりのホーム",
    en: "Platform after rain",
    descriptionZh: "夜间街景",
    tags: ["东京"],
  };

  for (const query of ["007", "索引 007", "索引7", "index:7", "id：007", "#007"]) {
    assert.equal(photoMatchesLibraryQuery(photo, "042", query), true, query);
  }
  for (const query of ["公开 042", "公開42", "public:42", "雨后的站台", "东京"]) {
    assert.equal(photoMatchesLibraryQuery(photo, "042", query), true, query);
  }
  assert.equal(photoMatchesLibraryQuery(photo, "042", "索引 042"), false);
  assert.equal(photoMatchesLibraryQuery(photo, "", "公开 042"), false);
  assert.equal(photoMatchesLibraryQuery(photo, "042", ""), true);

  const higherIndexPhoto = { ...photo, id: "109" };
  assert.equal(photoMatchesLibraryQuery(higherIndexPhoto, "010", "#10"), false);
  assert.equal(photoMatchesLibraryQuery(higherIndexPhoto, "010", "索引 10"), false);
  assert.equal(photoMatchesLibraryQuery(higherIndexPhoto, "010", "公开 10"), true);
  assert.equal(photoMatchesLibraryQuery(higherIndexPhoto, "010", "#109"), true);
});


test("public archive search matches stable numbers and multilingual photo metadata", () => {
  const photo = {
    ja: "雨上がりのホーム",
    zh: "雨后的站台",
    en: "Platform after rain",
    descriptionZh: "夜间街景",
    locationZh: "东京 新宿",
    date: "29.09.2026",
    camera: "Leica Q3",
    tags: ["蓝调时刻", "铁路"],
  };

  for (const query of ["113", "0113", "雨后的站台", "Platform after rain", "东京 新宿", "Leica Q3", "29.09.2026"]) {
    assert.equal(archivePhotoMatchesQuery(photo, "113", query), true, query);
  }
  assert.equal(archivePhotoMatchesQuery(photo, "113", "13"), false);
  assert.equal(archivePhotoMatchesQuery(photo, "113", "013"), false);
  assert.equal(archivePhotoMatchesQuery(photo, "113", "112"), false);

  for (const query of ["雨上がり", "platform", "夜间", "蓝调 铁路", "Leica"]) {
    assert.equal(archivePhotoMatchesQuery(photo, "113", query), true, query);
  }
  assert.equal(archivePhotoMatchesQuery(photo, "113", "大阪"), false);
  assert.equal(archivePhotoMatchesQuery(photo, "113", ""), true);
});


test("photo share links preserve the public hash route and reopen a specific photo", () => {
  const shareUrl = createPhotoShareUrl(
    " 052 ",
    "https://example.com/?studioPreview=1&source=archive#/collection/light-city-distance",
  );
  const parsed = new URL(shareUrl);

  assert.equal(parsed.hash, "#/collection/light-city-distance");
  assert.equal(parsed.searchParams.get("photo"), "052");
  assert.equal(parsed.searchParams.get("source"), "archive");
  assert.equal(parsed.searchParams.has("studioPreview"), false);
  assert.equal(sharedPhotoIdFromSearch(parsed.search), "052");
  assert.equal(sharedPhotoIdFromSearch("?photo=%20%20"), "");
  assert.equal(createPhotoShareUrl("", shareUrl), "");

  const cleaned = new URL(removePhotoShareParam(shareUrl));
  assert.equal(cleaned.searchParams.has("photo"), false);
  assert.equal(cleaned.searchParams.get("source"), "archive");
  assert.equal(cleaned.hash, "#/collection/light-city-distance");
});


test("cursor trail spring helper converges smoothly with expo easing bounds", () => {
  let spring = { x: 0, y: 0, vx: 0, vy: 0, speed: 0 };
  for (let frame = 0; frame < 12; frame += 1) {
    spring = stepSpringPoint(spring, 120, 40, 1 / 60);
  }
  assert.ok(spring.x > 100 && spring.x <= 122);
  assert.ok(spring.y > 30 && spring.y <= 41);
  assert.equal(easeOutExpo(0), 0);
  assert.equal(easeOutExpo(1), 1);
  assert.ok(easeOutExpo(0.5) > 0.9);
});
