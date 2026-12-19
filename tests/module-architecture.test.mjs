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
  buildCollectionDisplayModel,
  chapterAnchorId,
  collectionWorkMaxHeight,
  relatedPhotoGroupModel,
} from "../src/public/modules/collection/utils/collection-model.js";
import {
  clampLightboxIndex,
  resolveActiveLightboxWorks,
  resolveLightboxOpenSession,
  stepLightboxSession,
} from "../src/public/modules/lightbox/utils/lightbox-sequence.js";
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
  resolveRectBoundaryCrossing,
  sampleTrailPath,
  stepSpringPoint,
} from "../src/public/modules/shared/utils/cursor-trail-math.js";
import {
  createNativeWheelTracker,
  createWheelStepGate,
  nearestSnapIndex,
  normalizeWheelDeltaY,
  resolveCollectionWheelStep,
} from "../src/public/modules/collections/utils/collection-snap.js";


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


test("cursor trail spring and photo boundary crossing helpers pin fast swipes to rect edges", () => {
  let spring = { x: 0, y: 0, vx: 0, vy: 0, speed: 0 };
  for (let frame = 0; frame < 12; frame += 1) {
    spring = stepSpringPoint(spring, 120, 40, 1 / 60);
  }
  assert.ok(spring.x > 100 && spring.x <= 122);
  assert.ok(spring.y > 30 && spring.y <= 41);
  assert.equal(easeOutExpo(0), 0);
  assert.equal(easeOutExpo(1), 1);
  assert.ok(easeOutExpo(0.5) > 0.9);

  const rect = { left: 200, right: 500, top: 100, bottom: 400 };
  const entry = resolveRectBoundaryCrossing(50, 200, 350, 200, rect, true);
  assert.deepEqual(entry, { x: 200, y: 200 });

  const exit = resolveRectBoundaryCrossing(450, 250, 700, 250, rect, false);
  assert.deepEqual(exit, { x: 500, y: 250 });

  // Polyline sampling follows an L-shaped corner exactly without cutting across the diagonal.
  const sampled = sampleTrailPath(
    { x: 0, y: 0 },
    [
      { x: 50, y: 0, vx: 500, vy: 0, speed: 500 },
      { x: 50, y: 50, vx: 0, vy: 500, speed: 500 },
    ],
    0,
    () => 25,
    8,
  );
  assert.equal(sampled.spawns.length, 4);
  assert.deepEqual(
    sampled.spawns.map((point) => [point.x, point.y]),
    [
      [25, 0],
      [50, 0],
      [50, 25],
      [50, 50],
    ],
  );
  assert.deepEqual(sampled.endPoint, { x: 50, y: 50 });
});


test("collection snap stepper advances strictly one entry per gesture and releases outside bounds", () => {
  const targets = [1000, 1800, 2600, 3400];
  const common = {
    targets,
    listEndScrollY: 4200,
    sectionTopScrollY: 740,
    maxScrollY: 6000,
    availHeight: 800,
  };

  assert.equal(nearestSnapIndex(targets, 1760), 1);

  // Far above in HomeHero -> untouched native scroll
  assert.equal(resolveCollectionWheelStep({ ...common, scrollY: 200, deltaY: 100 }), null);

  // Approaching first entry -> snaps onto entry 0
  assert.deepEqual(resolveCollectionWheelStep({ ...common, scrollY: 740, deltaY: 100 }), {
    targetScrollY: 1000,
    mode: "item",
    index: 0,
  });

  // Settled on entry 0, strong wheel delta -> still steps strictly +1 to entry 1
  assert.deepEqual(resolveCollectionWheelStep({ ...common, scrollY: 1000, deltaY: 640 }), {
    targetScrollY: 1800,
    mode: "item",
    index: 1,
  });

  // Settled on last entry, scrolling down -> exits cleanly to RecentWorks
  assert.deepEqual(resolveCollectionWheelStep({ ...common, scrollY: 3400, deltaY: 120 }), {
    targetScrollY: 4200,
    mode: "exit-bottom",
    index: -1,
  });

  // Settled on entry 0, scrolling up -> exits cleanly to section intro
  assert.deepEqual(resolveCollectionWheelStep({ ...common, scrollY: 1000, deltaY: -120 }), {
    targetScrollY: 740,
    mode: "exit-top",
    index: -1,
  });

  // Approaching last entry from RecentWorks below -> snaps cleanly onto last entry only when close
  assert.equal(resolveCollectionWheelStep({ ...common, scrollY: 4000, deltaY: -120 }), null);
  assert.deepEqual(resolveCollectionWheelStep({ ...common, scrollY: 3640, deltaY: -120 }), {
    targetScrollY: 3400,
    mode: "item",
    index: 3,
  });

  // High-velocity flicks approaching from above or below are caught via projected native travel
  assert.equal(normalizeWheelDeltaY(3, 1, 800), 120);
  assert.equal(normalizeWheelDeltaY(1, 2, 800), 800);

  const tracker = createNativeWheelTracker(240, 1.2);
  let scrollY = 380;
  let caughtStep = null;
  for (let i = 0; i < 6; i += 1) {
    const now = 100 + i * 20;
    const projectedScrollY = tracker.project(now, scrollY, 100);
    const step = resolveCollectionWheelStep({ ...common, scrollY, projectedScrollY, deltaY: 100 });
    if (step) {
      caughtStep = { tick: i, scrollY, step };
      tracker.reset();
      break;
    }
    tracker.record(now, scrollY, 100);
    scrollY += 40; // compositor lags behind queued wheel ticks
  }
  assert.ok(caughtStep && caughtStep.scrollY >= 460 && caughtStep.scrollY < 700);
  assert.deepEqual(caughtStep.step, { targetScrollY: 1000, mode: "item", index: 0 });

  // Same predictive catch when flicking upward from RecentWorks below
  let upScrollY = 4020;
  let caughtUp = null;
  for (let i = 0; i < 6; i += 1) {
    const now = 500 + i * 20;
    const projectedScrollY = tracker.project(now, upScrollY, -100);
    const step = resolveCollectionWheelStep({ ...common, scrollY: upScrollY, projectedScrollY, deltaY: -100 });
    if (step) {
      caughtUp = { tick: i, upScrollY, step };
      tracker.reset();
      break;
    }
    tracker.record(now, upScrollY, -100);
    upScrollY -= 40;
  }
  assert.ok(caughtUp && caughtUp.upScrollY <= 3940 && caughtUp.upScrollY > 3700);
  assert.deepEqual(caughtUp.step, { targetScrollY: 3400, mode: "item", index: 3 });

  // Extreme high-velocity flicks from far above/below whose projected travel crosses
  // the boundary must still be caught immediately instead of blowing past all stages
  const fastDownTracker = createNativeWheelTracker(240, 1.2);
  let fastDownCaught = null;
  let fastDownY = 120;
  for (let i = 0; i < 8; i += 1) {
    const now = 1000 + i * 12;
    const projectedScrollY = fastDownTracker.project(now, fastDownY, 180);
    const step = resolveCollectionWheelStep({ ...common, scrollY: fastDownY, projectedScrollY, deltaY: 180 });
    if (step) {
      fastDownCaught = { tick: i, scrollY: fastDownY, projectedScrollY, step };
      break;
    }
    fastDownTracker.record(now, fastDownY, 180);
    fastDownY += 20; // heavy compositor lag during rapid flick
  }
  assert.ok(fastDownCaught && fastDownCaught.projectedScrollY >= 1000);
  assert.deepEqual(fastDownCaught.step, { targetScrollY: 1000, mode: "item", index: 0 });

  const fastUpTracker = createNativeWheelTracker(240, 1.2);
  let fastUpCaught = null;
  let fastUpY = 4280;
  for (let i = 0; i < 8; i += 1) {
    const now = 2000 + i * 12;
    const projectedScrollY = fastUpTracker.project(now, fastUpY, -180);
    const step = resolveCollectionWheelStep({ ...common, scrollY: fastUpY, projectedScrollY, deltaY: -180 });
    if (step) {
      fastUpCaught = { tick: i, scrollY: fastUpY, projectedScrollY, step };
      break;
    }
    fastUpTracker.record(now, fastUpY, -180);
    fastUpY -= 20;
  }
  assert.ok(fastUpCaught && fastUpCaught.projectedScrollY <= 3400);
  assert.deepEqual(fastUpCaught.step, { targetScrollY: 3400, mode: "item", index: 3 });

  // Small decaying trackpad inertia tail is absorbed briefly; continuous mouse wheel notches never lock up
  const gate = createWheelStepGate(560);
  assert.equal(gate.evaluate(100, 100), "ready");
  gate.commit(100, 100, "item");
  assert.equal(gate.evaluate(350, 24), "absorb");
  assert.equal(gate.evaluate(640, 18), "absorb");
  assert.equal(gate.evaluate(680, 12), "absorb");
  assert.equal(gate.evaluate(800, 20), "ready");

  // Continuous physical mouse wheel rolling (constant deltaY = 100 every 50ms) advances right after unlock
  const wheelGate = createWheelStepGate(500);
  wheelGate.commit(0, 100, "item");
  assert.equal(wheelGate.evaluate(460, 100), "absorb");
  assert.equal(wheelGate.evaluate(510, 100), "ready");
});


test("collection display model builds adjacent lightbox sequences across reverseDisplay, groups, covers, and repeated photos", () => {
  const photoMap = new Map([
    ["cover-out", { id: "cover-out" }],
    ["a", { id: "a" }],
    ["b", { id: "b" }],
    ["c", { id: "c" }],
    ["d", { id: "d" }],
    ["e", { id: "e" }],
  ]);

  const inStoryCollection = {
    coverPhotoId: "b",
    photoIds: ["b", "a", "c", "d", "e"],
    exhibits: [
      {
        id: "rev",
        reverseDisplay: true,
        works: ["a", "b", "c"],
        photoGroups: [{ id: "g1", layout: "stack", photoIds: ["c", "a"] }],
      },
      {
        id: "next",
        works: ["d", "a", "e"],
      },
    ],
  };

  const inStoryModel = buildCollectionDisplayModel(inStoryCollection, photoMap);
  // reverseDisplay reverses works to ["c", "b", "a"]; group g1 appears first (at "c")
  // and follows relatedPhotoGroupModel order (sorted by unreversed exhibit.works -> ["a", "c"]).
  assert.deepEqual(inStoryModel.storyPhotoIds, ["a", "c", "b", "d", "a", "e"]);
  assert.deepEqual(inStoryModel.chapterLightboxPhotoIds, ["a", "c", "b", "d", "a", "e"]);
  assert.deepEqual(inStoryModel.coverLightboxPhotoIds, ["b", "a", "c", "d", "a", "e"]);
  assert.deepEqual(inStoryModel.exhibits[0].blocks.map((block) => (
    block.type === "group" ? block.sequenceIndices : block.sequenceIndex
  )), [[0, 1], 2]);
  assert.deepEqual(inStoryModel.exhibits[1].blocks.map((block) => block.sequenceIndex), [3, 4, 5]);

  const externalCoverCollection = {
    coverPhotoId: "cover-out",
    photoIds: ["cover-out", "a", "b"],
    exhibits: [
      { id: "first", works: ["a", "b"] },
    ],
  };
  const externalModel = buildCollectionDisplayModel(externalCoverCollection, photoMap);
  assert.deepEqual(externalModel.storyPhotoIds, ["a", "b"]);
  assert.deepEqual(externalModel.chapterLightboxPhotoIds, ["cover-out", "a", "b"]);
  assert.deepEqual(externalModel.coverLightboxPhotoIds, ["cover-out", "a", "b"]);
  assert.deepEqual(externalModel.exhibits[0].blocks.map((block) => block.sequenceIndex), [1, 2]);
});


test("lightbox sequence helpers resolve contextual sessions, preserve duplicate positions, and handle shrinking photo maps", () => {
  const photoMap = new Map([
    ["a", { id: "a" }],
    ["b", { id: "b" }],
    ["c", { id: "c" }],
  ]);
  const defaultWorks = [{ id: "c" }, { id: "b" }, { id: "a" }];
  const defaultIndexMap = new Map(defaultWorks.map((work, index) => [work.id, index]));

  // Exact index match distinguishes repeated occurrences of the same photo ID.
  const duplicateSession = resolveLightboxOpenSession("a", { photoIds: ["a", "b", "a", "c"], index: 2 }, defaultIndexMap, photoMap);
  assert.deepEqual(duplicateSession, { photoIds: ["a", "b", "a", "c"], index: 2 });

  // Omitted options fall back to the default global sequence (Archive behavior).
  const archiveSession = resolveLightboxOpenSession("b", null, defaultIndexMap, photoMap);
  assert.deepEqual(archiveSession, { photoIds: null, index: 1 });
  assert.equal(resolveActiveLightboxWorks(archiveSession, defaultWorks, photoMap), defaultWorks);
  assert.equal(resolveLightboxOpenSession("missing", null, defaultIndexMap, photoMap), null);

  // Wrap-around stepping and single-photo no-op.
  assert.deepEqual(stepLightboxSession(duplicateSession, 1, 4), { photoIds: ["a", "b", "a", "c"], index: 3 });
  assert.deepEqual(stepLightboxSession({ photoIds: ["a", "b"], index: 0 }, -1, 2), { photoIds: ["a", "b"], index: 1 });
  const singleSession = { photoIds: ["a"], index: 0 };
  assert.equal(stepLightboxSession(singleSession, 1, 1), singleSession);

  // Shrinking photoMap filters removed IDs and clamps active index safely.
  const shrunkMap = new Map([["a", { id: "a" }]]);
  const resolvedShrunk = resolveActiveLightboxWorks({ photoIds: ["a", "b", "c"], index: 2 }, defaultWorks, shrunkMap);
  assert.deepEqual(resolvedShrunk, [{ id: "a" }]);
  assert.equal(clampLightboxIndex(2, resolvedShrunk.length), 0);
  assert.equal(clampLightboxIndex(0, 0), null);
  assert.equal(clampLightboxIndex(null, 3), null);
});
