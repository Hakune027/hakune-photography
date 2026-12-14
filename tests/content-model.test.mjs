import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  createPublicPhotoNumberMap,
  normalizeContent,
  publicPhotoIds,
  validateContentModel,
} from "../src/content-model.js";
import {
  INK_BLOOM_MAX_WATERMARKS,
  buildCollectionPoemLines,
  buildCollectionWatermarks,
  isCollectionEntryStyle,
  normalizeCollectionEntryStyle,
  normalizeInkBloomConfig,
  resolveCollectionInkBloomConfig,
} from "../src/shared/layouts/collection-entry-style.js";
import { getStudioExhibitType, resolveExhibitLayout, resolveRelatedGroupLayout } from "../src/shared/layouts/exhibit-layout.js";

function createContentFixture() {
  return {
    schemaVersion: 1,
    site: {
      archiveName: "ARCHIVE",
      defaultCollectionId: "main",
      heroCoverPreset: "editorial",
      heroPhotoId: "101",
      nextPublicPhotoNumber: 5,
    },
    theme: { paper: "#f4f1e8" },
    photos: [
      { id: "101", publicNumber: 1, zh: "照片一" },
      { id: "102", publicNumber: 2, zh: "照片二" },
      { id: "103", publicNumber: 3, zh: "照片三" },
      { id: "104", publicNumber: 4, zh: "照片四" },
    ],
    collections: [
      {
        id: "main",
        status: "published",
        coverPhotoId: "101",
        photoIds: ["101", "102", "103", "104"],
        exhibits: [
          {
            id: "chapter-1",
            type: "auto",
            works: ["102", "103", "104"],
          },
        ],
      },
    ],
  };
}

async function readRepositoryContent() {
  try {
    return JSON.parse(await readFile(new URL("../content/site.json", import.meta.url), "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

const content = createContentFixture();
const repositoryContent = await readRepositoryContent();

test("independent sound volumes survive saving and migrate the former shared volume", () => {
  const independent = structuredClone(content);
  independent.site.soundVolumes = { click: 0.2, shutter: 0.65, friction: 0 };
  const roundTrip = JSON.parse(JSON.stringify(normalizeContent(independent)));
  assert.deepEqual(roundTrip.site.soundVolumes, independent.site.soundVolumes);
  assert.deepEqual(validateContentModel(roundTrip), []);
  for (const volume of [0, 0.35, 1]) {
    const draft = structuredClone(content);
    draft.site.soundVolume = volume;
    const saved = JSON.parse(JSON.stringify(normalizeContent(draft)));
    assert.deepEqual(saved.site.soundVolumes, { click: volume / 2, shutter: volume / 2, friction: volume / 2 });
    assert.equal(saved.site.soundVolume, undefined);
    assert.deepEqual(validateContentModel(saved), []);
  }
  assert.deepEqual(normalizeContent(structuredClone(content)).site.soundVolumes, { click: 0.5, shutter: 0.5, friction: 0.5 });
  for (const volume of [-1, 2, "0.5", null, NaN]) {
    const invalid = structuredClone(content);
    invalid.site.soundVolume = volume;
    assert.ok(validateContentModel(invalid).some((error) => error.includes("音效音量")));
    for (const key of ["click", "shutter", "friction"]) {
      delete invalid.site.soundVolume;
      invalid.site.soundVolumes = { [key]: volume };
      assert.ok(validateContentModel(invalid).some((error) => error.includes("音效音量")));
    }
  }
});

test("exhibition presets survive Studio save normalization and public resolution", () => {
  for (const layout of ["aperture", "horizon", "scroll", "echo", "spread", "salon", "rhythm", "screening"]) {
    const draft = structuredClone(content);
    const chapter = draft.collections[0].exhibits.find((item) => item.works.length >= 2);
    const photoIds = chapter.works.slice(0, 2);
    chapter.photoGroups = [{ id: "layout-round-trip", layout, photoIds }];
    const normalized = normalizeContent(draft);
    const saved = JSON.parse(JSON.stringify(normalized));
    const group = saved.collections[0].exhibits.find((item) => item.id === chapter.id).photoGroups[0];
    assert.deepEqual(validateContentModel(saved), [], layout);
    assert.equal(group.layout, layout);
    assert.equal(resolveRelatedGroupLayout(group), layout);
    assert.deepEqual(group.photoIds, photoIds);
  }
});

test("content fixture has the required top-level structure", () => {
  assert.equal(content.schemaVersion, 1);
  assert.ok(content.site?.archiveName);
  assert.ok(content.theme?.paper);
  assert.ok(Array.isArray(content.photos));
  assert.ok(Array.isArray(content.collections));
  assert.ok(content.collections.length > 0);
});

test("content normalization passes the same validation used by Studio saves", () => {
  const normalized = normalizeContent(structuredClone(content));
  assert.deepEqual(validateContentModel(normalized), []);
});

test("collection ink-bloom entry style and workbench config normalize and validate cleanly", () => {
  assert.equal(isCollectionEntryStyle("editorial"), true);
  assert.equal(isCollectionEntryStyle("ink-bloom"), true);
  assert.equal(normalizeCollectionEntryStyle("ink-bloom"), "ink-bloom");
  assert.equal(isCollectionEntryStyle("washi-veil"), true);
  assert.equal(normalizeCollectionEntryStyle("washi-veil"), "washi-veil");
  assert.equal(normalizeCollectionEntryStyle("unknown"), "editorial");

  const draft = structuredClone(content);
  draft.collections[0].entryStyle = "ink-bloom";
  draft.collections[0].entryInkBloom = {
    poem: ["朝雾漫过石阶", "  ", "风停在松针之间\r"],
    poemStyle: {
      orientation: "horizontal",
      position: "bottom-left",
      font: "cormorant",
      size: 99,
      tracking: 0.123,
      gap: 2,
      inkTheme: "dark",
      offsetX: 999,
      offsetY: -999,
    },
    watermarks: Array.from({ length: 8 }, (_, idx) => ({
      text: `WM ${idx}`,
      style: idx === 0 ? "invalid" : "mono",
      pos: idx === 0 ? "invalid" : "top-right",
      visible: idx !== 1,
    })),
  };

  const normalized = normalizeContent(draft);
  assert.deepEqual(validateContentModel(normalized), []);
  assert.equal(normalized.collections[0].entryStyle, "ink-bloom");
  assert.deepEqual(normalized.collections[0].entryInkBloom.poem, ["朝雾漫过石阶", "风停在松针之间"]);
  assert.deepEqual(normalized.collections[0].entryInkBloom.poemStyle, {
    orientation: "horizontal",
    position: "bottom-left",
    font: "cormorant",
    size: 36,
    tracking: 0.12,
    gap: 10,
    inkTheme: "dark",
    offsetX: 500,
    offsetY: -400,
  });
  assert.equal(normalized.collections[0].entryInkBloom.watermarks.length, INK_BLOOM_MAX_WATERMARKS);
  assert.equal(normalized.collections[0].entryInkBloom.watermarks[0].style, "mincho");
  assert.equal(normalized.collections[0].entryInkBloom.watermarks[0].pos, "top-left");
  assert.equal(normalized.collections[0].entryInkBloom.watermarks[1].visible, false);

  const invalid = structuredClone(content);
  invalid.collections[0].entryStyle = "unsupported";
  invalid.collections[0].washiBackPhotoId = "missing-photo-id";
  invalid.collections[0].entryInkBloom = {
    poem: "not-an-array",
    poemStyle: "not-an-object",
    watermarks: Array.from({ length: INK_BLOOM_MAX_WATERMARKS + 1 }, () => ({ text: "x" })),
  };
  const errors = validateContentModel(invalid).join("\n");
  assert.match(errors, /入口样式无效/);
  assert.match(errors, /和纸底片照片不存在/);
  assert.match(errors, /入口墨迹显影诗句必须是数组/);
  assert.match(errors, /入口墨迹显影排版配置必须是对象/);
  assert.match(errors, /入口墨迹显影水印最多支持/);

  const washiDraft = structuredClone(content);
  washiDraft.collections[0].entryStyle = "washi-veil";
  washiDraft.collections[0].washiBackPhotoId = washiDraft.photos[0].id;
  assert.equal(normalizeContent(washiDraft).collections[0].washiBackPhotoId, washiDraft.photos[0].id);
  washiDraft.collections[0].washiBackPhotoId = "missing-photo-id";
  assert.equal(normalizeContent(washiDraft).collections[0].washiBackPhotoId, undefined);

  const defaults = normalizeInkBloomConfig(undefined);
  assert.equal(defaults.poem.length, 2);
  assert.equal(defaults.poemStyle.orientation, "vertical");
  assert.equal(defaults.poemStyle.inkTheme, "auto");
  assert.equal(defaults.syncCollectionPoem, true);
  assert.equal(defaults.syncCollectionWatermarks, true);

  const sampleCollection = {
    titleZh: "在临安",
    titleJa: "臨安に",
    titleEn: "In Lin'an",
    introZh: "在临安的那些日子\n光影在屋檐下停留",
    introJa: "臨安にいたあの頃",
    photoIds: ["01", "02", "03"],
  };
  assert.deepEqual(buildCollectionPoemLines(sampleCollection, { language: "zh" }), [
    "在临安的那些日子",
    "光影在屋檐下停留",
  ]);
  assert.deepEqual(buildCollectionPoemLines(sampleCollection, { language: "ja" }), [
    "臨安にいたあの頃",
  ]);
  const zhWatermarks = buildCollectionWatermarks(sampleCollection, { language: "zh", updatedDate: "19.11.2026" });
  assert.deepEqual(zhWatermarks.map((item) => [item.text, item.style, item.pos]), [
    ["在临安", "mincho", "top-left"],
    ["IN LIN'AN", "outline", "bottom-left"],
    ["19.11.2026 · 3 PHOTOGRAPHS", "mono", "bottom-left-sub"],
  ]);
  const jaResolved = resolveCollectionInkBloomConfig(sampleCollection, { language: "ja", updatedDate: "19.11.2026" });
  assert.deepEqual(jaResolved.poem, ["臨安にいたあの頃"]);
  assert.equal(jaResolved.watermarks[0].text, "臨安に");

  const customResolved = resolveCollectionInkBloomConfig({
    ...sampleCollection,
    entryInkBloom: {
      syncCollectionPoem: false,
      poem: ["自定义诗句"],
      syncCollectionWatermarks: false,
      watermarks: [{ text: "CUSTOM", style: "mono", pos: "center", visible: true, offsetX: 42, offsetY: -18 }],
    },
  }, { language: "zh", updatedDate: "19.11.2026" });
  assert.deepEqual(customResolved.poem, ["自定义诗句"]);
  assert.deepEqual(customResolved.watermarks, [
    { text: "CUSTOM", style: "mono", pos: "center", visible: true, offsetX: 42, offsetY: -18 },
  ]);

  const syncedOffsetResolved = resolveCollectionInkBloomConfig({
    ...sampleCollection,
    entryInkBloom: {
      watermarkOffsets: {
        title: { x: 24, y: -12 },
        english: { x: 1000, y: -900 },
        meta: { x: 15, y: 8 },
      },
    },
  }, { language: "ja", updatedDate: "19.11.2026" });
  assert.deepEqual(syncedOffsetResolved.watermarks.map((item) => [item.slot, item.offsetX, item.offsetY]), [
    ["title", 24, -12],
    ["english", 600, -450],
    ["meta", 15, 8],
  ]);
});

test("identifiers are unique and removed legacy fields stay removed", () => {
  assert.equal(new Set(content.photos.map((photo) => photo.id)).size, content.photos.length);
  assert.equal(new Set(content.collections.map((collection) => collection.id)).size, content.collections.length);
  assert.ok(content.collections.some((collection) => collection.id === content.site.defaultCollectionId));

  for (const collection of content.collections) {
    assert.equal("slug" in collection, false, `${collection.id} does not keep the removed slug field`);
    assert.equal(new Set(collection.exhibits.map((exhibit) => exhibit.id)).size, collection.exhibits.length);
    for (const exhibit of collection.exhibits) {
      assert.equal("groupBy" in exhibit, false, `${exhibit.id} does not keep the removed groupBy field`);
    }
  }
});

test("every collection, cover, and chapter reference resolves to a photo", () => {
  const photoIds = new Set(content.photos.map((photo) => photo.id));

  for (const collection of content.collections) {
    assert.ok(photoIds.has(collection.coverPhotoId), `${collection.id} has a valid cover`);
    assert.equal(new Set(collection.photoIds).size, collection.photoIds.length, `${collection.id} does not repeat a photo`);
    for (const photoId of collection.photoIds) assert.ok(photoIds.has(photoId), `${collection.id} includes ${photoId}`);

    const collectionPhotoIds = new Set(collection.photoIds);
    for (const exhibit of collection.exhibits) {
      assert.ok(Array.isArray(exhibit.works), `${exhibit.id} has a photo list`);
      assert.equal(new Set(exhibit.works).size, exhibit.works.length, `${exhibit.id} does not repeat a photo`);
      for (const photoId of exhibit.works) {
        assert.ok(photoIds.has(photoId), `${exhibit.id} resolves ${photoId}`);
        assert.ok(collectionPhotoIds.has(photoId), `${exhibit.id} is synchronized to its collection`);
      }
    }
  }
});

test("public photo numbering is stable and independent from internal photo ids", () => {
  const publishedCollections = content.collections.filter((collection) => collection.status !== "draft" && collection.exhibits.length > 0);
  const orderedIds = publicPhotoIds(content, publishedCollections);
  const publicNumbers = createPublicPhotoNumberMap(content, publishedCollections);

  assert.equal(publicNumbers.size, orderedIds.length);
  orderedIds.forEach((photoId) => {
    const photo = content.photos.find((item) => item.id === photoId);
    assert.equal(publicNumbers.get(photoId), String(photo.publicNumber).padStart(2, "0"));
  });
});

test("public photo numbers do not shift after deletion and newly added photos fill the lowest gap", () => {
  const draft = normalizeContent(structuredClone(content));
  const publishedCollections = draft.collections.filter((collection) => collection.status !== "draft" && collection.exhibits.length > 0);
  const orderedIds = publicPhotoIds(draft, publishedCollections);
  const deletedId = orderedIds[1];
  const followingId = orderedIds[2];
  const deletedNumber = draft.photos.find((photo) => photo.id === deletedId).publicNumber;
  const followingNumber = draft.photos.find((photo) => photo.id === followingId).publicNumber;
  const nextNumber = draft.site.nextPublicPhotoNumber;

  draft.photos = draft.photos.filter((photo) => photo.id !== deletedId);
  for (const collection of draft.collections) {
    collection.exhibits.forEach((exhibit) => {
      exhibit.works = exhibit.works.filter((photoId) => photoId !== deletedId);
    });
    if (collection.coverPhotoId === deletedId) collection.coverPhotoId = collection.exhibits.flatMap((exhibit) => exhibit.works)[0];
  }
  normalizeContent(draft);

  assert.equal(draft.photos.find((photo) => photo.id === followingId).publicNumber, followingNumber);
  assert.equal(draft.photos.some((photo) => photo.publicNumber === deletedNumber), false);

  const newPhoto = { ...draft.photos[0], id: "new-photo" };
  delete newPhoto.publicNumber;
  draft.photos.push(newPhoto);
  normalizeContent(draft);

  assert.equal(newPhoto.publicNumber, deletedNumber);
  assert.equal(draft.site.nextPublicPhotoNumber, nextNumber);
});

test("content validation rejects broken defaults, duplicate ids, and missing references", () => {
  const broken = normalizeContent(structuredClone(content));
  broken.site.defaultCollectionId = "missing-collection";
  broken.photos.push({ ...broken.photos[0] });
  broken.collections[0].exhibits[0].works.push("missing-photo");
  broken.collections[0].photoIds.push(broken.collections[0].photoIds[0]);

  const errors = validateContentModel(broken).join("\n");
  assert.match(errors, /默认分类不存在/);
  assert.match(errors, /照片编号重复或为空/);
  assert.match(errors, /不存在的照片/);
  assert.match(errors, /重复引用照片/);
});

test("content validation rejects legacy fields and unsynchronized derived photo lists", () => {
  const broken = normalizeContent(structuredClone(content));
  const collection = broken.collections[0];
  const exhibit = collection.exhibits[0];
  const extraPhotoId = broken.photos.find((photo) => !collection.photoIds.includes(photo.id))?.id;

  collection.slug = "legacy-slug";
  exhibit.groupBy = "legacy-group";
  if (extraPhotoId) collection.photoIds.push(extraPhotoId);
  else collection.photoIds.reverse();

  const errors = validateContentModel(broken).join("\n");
  assert.match(errors, /已移除字段 slug/);
  assert.match(errors, /已移除字段 groupBy/);
  assert.match(errors, /照片列表未与封面和章节顺序同步/);
});

test("automatic exhibit layouts scale with the number of photographs", () => {
  assert.equal(resolveExhibitLayout({ type: "auto", works: ["01"] }), "focus");
  assert.equal(resolveExhibitLayout({ type: "auto", works: ["01", "02"] }), "pair");
  assert.equal(resolveExhibitLayout({ type: "auto", works: ["01", "02", "03"] }), "trio");
  assert.equal(resolveExhibitLayout({ type: "auto", works: ["01", "02", "03", "04", "05", "06"] }), "editorial");
});

test("legacy layout names still migrate to conflict-free current layouts", () => {
  assert.equal(getStudioExhibitType("diptych"), "auto");
  assert.equal(resolveExhibitLayout({ type: "diptych", align: "right", works: ["01", "02", "03", "04"] }), "editorial");
  assert.equal(resolveExhibitLayout({ type: "grid", align: "left", works: Array(12).fill("01") }), "grid");
});

test("music collections normalize and validate track references", () => {
  const validDraft = structuredClone(content);
  validDraft.musicCollections = [
    { id: "col-1", title: "  さくら、もゆ。  ", subtitle: "  favorite  ", coverTrackId: "track-2" },
    { id: "col-2", title: "Empty Sub", subtitle: "   ", coverTrackId: "track-1" },
  ];
  validDraft.musicTracks = [
    { id: "track-1", src: "/audio/1.mp3", title: "One", artist: "A", duration: 90, collectionId: "col-1" },
    { id: "track-2", src: "/audio/2.mp3", title: "Two", artist: "B", duration: 120, collectionId: "  col-1  " },
    { id: "track-3", src: "/audio/3.mp3", title: "Three", artist: "C", duration: 100, collectionId: "missing-col" },
  ];

  const normalized = normalizeContent(validDraft);
  assert.deepEqual(validateContentModel(normalized), []);
  assert.equal(normalized.musicCollections[0].title, "さくら、もゆ。");
  assert.equal(normalized.musicCollections[0].subtitle, "favorite");
  assert.equal(normalized.musicCollections[0].coverTrackId, "track-2");
  assert.equal("subtitle" in normalized.musicCollections[1], false);
  assert.equal("coverTrackId" in normalized.musicCollections[1], false);
  assert.equal(normalized.musicTracks[1].collectionId, "col-1");
  assert.equal("collectionId" in normalized.musicTracks[2], false);

  const invalidDraft = structuredClone(content);
  invalidDraft.musicCollections = [
    { id: "dup", title: "" },
    { id: "dup", title: "Valid", coverTrackId: "track-x" },
  ];
  invalidDraft.musicTracks = [
    { id: "track-x", src: "/audio/x.mp3", title: "Track X", collectionId: "unknown-col" },
  ];

  const errors = validateContentModel(invalidDraft).join("\n");
  assert.match(errors, /音乐合集编号重复或为空/);
  assert.match(errors, /缺少名称/);
  assert.match(errors, /所属合集不存在/);
  assert.match(errors, /封面曲目不存在或不属于该合集/);
});

test("repository content passes the content model when content/site.json is present", {
  skip: repositoryContent ? false : "content/site.json is not included in this source package",
}, () => {
  assert.equal(repositoryContent.schemaVersion, 1);
  assert.ok(repositoryContent.site?.archiveName);
  assert.ok(repositoryContent.theme?.paper);
  assert.ok(Array.isArray(repositoryContent.photos));
  assert.ok(Array.isArray(repositoryContent.collections));
  assert.equal(new Set(repositoryContent.photos.map((photo) => photo.id)).size, repositoryContent.photos.length);
  assert.equal(new Set(repositoryContent.collections.map((collection) => collection.id)).size, repositoryContent.collections.length);

  const photoIds = new Set(repositoryContent.photos.map((photo) => photo.id));
  for (const collection of repositoryContent.collections) {
    assert.equal("slug" in collection, false, `${collection.id} does not keep the removed slug field`);
    assert.equal(new Set(collection.exhibits.map((exhibit) => exhibit.id)).size, collection.exhibits.length);
    assert.ok(photoIds.has(collection.coverPhotoId), `${collection.id} has a valid cover`);
    for (const photoId of collection.photoIds) assert.ok(photoIds.has(photoId), `${collection.id} includes ${photoId}`);
    for (const exhibit of collection.exhibits) {
      assert.equal("groupBy" in exhibit, false, `${exhibit.id} does not keep the removed groupBy field`);
      for (const photoId of exhibit.works) assert.ok(photoIds.has(photoId), `${exhibit.id} resolves ${photoId}`);
    }
  }

  const normalized = normalizeContent(structuredClone(repositoryContent));
  assert.deepEqual(validateContentModel(normalized), []);
});
