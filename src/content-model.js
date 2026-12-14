import {
  isCollectionEntryStyle,
  isWashiInkMode,
  normalizeCollectionEntryStyle,
  normalizeInkBloomConfig,
  normalizeWashiInkMode,
  validateInkBloomConfig,
} from "./shared/layouts/collection-entry-style.js";
import { DEFAULT_HERO_COVER_PRESET, isHeroCoverPreset } from "./shared/layouts/hero-cover-presets.js";
import { relatedLayoutIds } from "./shared/layouts/related-layouts.js";
import { normalizeSoundVolumes, SOUND_VOLUME_KEYS } from "./shared/interaction-sound-settings.js";
import {
  isExhibitWeather,
  normalizeExhibitWeather,
  normalizeSeasonalAtmosphere,
  validateSeasonalAtmosphere,
} from "./shared/seasonal-atmosphere-settings.js";

const relatedGroupLayouts = new Set(relatedLayoutIds);

function normalizedPublicPhotoNumber(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function firstAvailablePublicPhotoNumber(claimedNumbers) {
  let number = 1;
  while (claimedNumbers.has(number)) number += 1;
  return number;
}

function publishedCollections(content) {
  return (content?.collections || [])
    .filter((collection) => collection.status !== "draft" && (collection.exhibits || []).length > 0);
}

export function normalizeExhibitPhotoGroups(exhibit) {
  if (!exhibit || !Array.isArray(exhibit.photoGroups)) {
    if (exhibit) delete exhibit.photoGroups;
    return exhibit;
  }

  const workIds = new Set(Array.isArray(exhibit.works) ? exhibit.works : []);
  const claimedPhotoIds = new Set();
  const groupIds = new Set();
  const normalizedGroups = [];

  exhibit.photoGroups.forEach((group, index) => {
    if (!group || typeof group !== "object") return;

    let id = String(group.id || `related-${index + 1}`).trim();
    if (!id) id = `related-${index + 1}`;
    if (groupIds.has(id)) {
      let suffix = 2;
      while (groupIds.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }

    const photoIds = [];
    for (const photoId of Array.isArray(group.photoIds) ? group.photoIds : []) {
      if (!workIds.has(photoId) || claimedPhotoIds.has(photoId) || photoIds.includes(photoId)) continue;
      photoIds.push(photoId);
      if (photoIds.length === 6) break;
    }

    if (photoIds.length < 2) return;

    photoIds.forEach((photoId) => claimedPhotoIds.add(photoId));
    groupIds.add(id);
    normalizedGroups.push({
      id,
      layout: relatedGroupLayouts.has(group.layout) ? group.layout : "auto",
      photoIds,
    });
  });

  if (normalizedGroups.length) exhibit.photoGroups = normalizedGroups;
  else delete exhibit.photoGroups;
  return exhibit;
}

export function chapterPhotoIds(collection) {
  return [...new Set((collection?.exhibits || []).flatMap((exhibit) => exhibit.works || []))];
}

export function syncCollectionPhotoIds(content) {
  const validPhotoIds = new Set((content?.photos || []).map((photo) => photo.id));
  for (const collection of content?.collections || []) {
    const compatibleIds = [collection.coverPhotoId, ...chapterPhotoIds(collection)]
      .filter((photoId) => photoId && validPhotoIds.has(photoId));
    collection.photoIds = [...new Set(compatibleIds)];
  }
  return content;
}

export function removeLegacyCollectionFields(content) {
  for (const collection of content?.collections || []) {
    delete collection.slug;
    for (const exhibit of collection.exhibits || []) {
      delete exhibit.groupBy;
      normalizeExhibitPhotoGroups(exhibit);
    }
  }
  return content;
}

export function normalizeContent(content) {
  syncCollectionPhotoIds(content);
  removeLegacyCollectionFields(content);

  const validPhotoIds = new Set((content.photos || []).map((photo) => photo.id));

  if (content?.site && typeof content.site === "object") {
    content.site.soundVolumes = normalizeSoundVolumes(content.site.soundVolumes, content.site.soundVolume);
    delete content.site.soundVolume;
    content.site.seasonalAtmosphere = normalizeSeasonalAtmosphere(content.site.seasonalAtmosphere);
    if (!isHeroCoverPreset(content.site.heroCoverPreset)) content.site.heroCoverPreset = DEFAULT_HERO_COVER_PRESET;
    if (content.site.heroPhotoId && !validPhotoIds.has(content.site.heroPhotoId)) delete content.site.heroPhotoId;
  }

  for (const collection of content?.collections || []) {
    if (!collection || typeof collection !== "object") continue;
    if (collection.entryStyle !== undefined) {
      collection.entryStyle = normalizeCollectionEntryStyle(collection.entryStyle);
    }
    if (collection.entryInkBloom !== undefined) {
      collection.entryInkBloom = normalizeInkBloomConfig(collection.entryInkBloom);
    }
    if (collection.washiBackPhotoId !== undefined) {
      const normalizedBackId = String(collection.washiBackPhotoId || "").trim();
      if (!normalizedBackId || !validPhotoIds.has(normalizedBackId)) delete collection.washiBackPhotoId;
      else collection.washiBackPhotoId = normalizedBackId;
    }
    if (collection.washiInkMode !== undefined) {
      const mode = normalizeWashiInkMode(collection.washiInkMode);
      if (mode === "auto") delete collection.washiInkMode;
      else collection.washiInkMode = mode;
    }
    for (const exhibit of collection.exhibits || []) {
      if (!exhibit || typeof exhibit !== "object") continue;
      if (exhibit.weatherEffect !== undefined) {
        const weather = normalizeExhibitWeather(exhibit.weatherEffect);
        if (weather === "inherit") delete exhibit.weatherEffect;
        else exhibit.weatherEffect = weather;
      }
    }
  }

  assignStablePublicPhotoNumbers(content);

  const validMusicCollectionIds = new Set();
  if (Array.isArray(content?.musicCollections)) {
    const normalizedMusicCollections = [];
    for (const item of content.musicCollections) {
      if (!item || typeof item !== "object") continue;
      item.id = String(item.id || "").trim();
      item.title = String(item.title || "").trim();
      if (item.subtitle !== undefined) {
        const subtitle = String(item.subtitle || "").trim();
        if (subtitle) item.subtitle = subtitle;
        else delete item.subtitle;
      }
      if (item.id) validMusicCollectionIds.add(item.id);
      normalizedMusicCollections.push(item);
    }
    content.musicCollections = normalizedMusicCollections;
  }

  if (Array.isArray(content?.musicTracks)) {
    for (const track of content.musicTracks) {
      if (!track || typeof track !== "object") continue;
      if (track.collectionId !== undefined) {
        const collectionId = String(track.collectionId || "").trim();
        if (collectionId && validMusicCollectionIds.has(collectionId)) track.collectionId = collectionId;
        else delete track.collectionId;
      }
    }
  }

  if (Array.isArray(content?.musicCollections)) {
    const trackCollectionMap = new Map(
      (Array.isArray(content?.musicTracks) ? content.musicTracks : [])
        .filter((track) => track && typeof track === "object" && String(track.id || "").trim())
        .map((track) => [String(track.id).trim(), String(track.collectionId || "").trim()]),
    );
    for (const item of content.musicCollections) {
      if (item.coverTrackId !== undefined) {
        const coverTrackId = String(item.coverTrackId || "").trim();
        if (coverTrackId && trackCollectionMap.get(coverTrackId) === item.id) {
          item.coverTrackId = coverTrackId;
        } else {
          delete item.coverTrackId;
        }
      }
    }
  }

  return content;
}

export function publicPhotoIds(content, collections = content?.collections || []) {
  const validPhotoIds = new Set((content?.photos || []).map((photo) => photo.id));
  return [...new Set(collections
    .flatMap((collection) => collection.photoIds || [])
    .filter((photoId) => validPhotoIds.has(photoId)))];
}

export function createPublicPhotoNumberMap(content, collections = content?.collections || []) {
  const photoMap = new Map((content?.photos || []).map((photo) => [photo.id, photo]));
  const reservedNumbers = new Set((content?.photos || [])
    .map((photo) => normalizedPublicPhotoNumber(photo.publicNumber))
    .filter(Boolean));

  return new Map(publicPhotoIds(content, collections).map((photoId) => {
    const storedNumber = normalizedPublicPhotoNumber(photoMap.get(photoId)?.publicNumber);
    if (storedNumber) return [photoId, String(storedNumber).padStart(2, "0")];
    const publicNumber = firstAvailablePublicPhotoNumber(reservedNumbers);
    reservedNumbers.add(publicNumber);
    return [photoId, String(publicNumber).padStart(2, "0")];
  }));
}

export function assignStablePublicPhotoNumbers(content) {
  if (!content?.site || !Array.isArray(content.photos)) return content;

  const claimedNumbers = new Set();
  let maximumNumber = 0;

  for (const photo of content.photos) {
    const publicNumber = normalizedPublicPhotoNumber(photo.publicNumber);
    if (!publicNumber || claimedNumbers.has(publicNumber)) {
      delete photo.publicNumber;
      continue;
    }
    photo.publicNumber = publicNumber;
    claimedNumbers.add(publicNumber);
    maximumNumber = Math.max(maximumNumber, publicNumber);
  }

  let nextNumber = Math.max(
    normalizedPublicPhotoNumber(content.site.nextPublicPhotoNumber) || 1,
    maximumNumber + 1,
  );

  for (const photo of content.photos) {
    if (normalizedPublicPhotoNumber(photo.publicNumber)) continue;
    const availableNumber = firstAvailablePublicPhotoNumber(claimedNumbers);
    photo.publicNumber = availableNumber;
    claimedNumbers.add(availableNumber);
    maximumNumber = Math.max(maximumNumber, availableNumber);
    if (availableNumber >= nextNumber) nextNumber = availableNumber + 1;
  }

  content.site.nextPublicPhotoNumber = Math.max(nextNumber, maximumNumber + 1);
  return content;
}

export function validateContentModel(content) {
  const errors = [];

  if (!content || typeof content !== "object" || Array.isArray(content)) {
    return ["内容必须是对象"];
  }
  if (!content.site || typeof content.site !== "object") errors.push("缺少网站设置");
  if (!content.theme || typeof content.theme !== "object") errors.push("缺少主题设置");
  if (!Array.isArray(content.photos)) errors.push("照片资料必须是数组");
  if (!Array.isArray(content.collections)) errors.push("分类资料必须是数组");
  if (errors.length) return errors;

  if (content.site.soundVolume !== undefined && (typeof content.site.soundVolume !== "number"
    || !Number.isFinite(content.site.soundVolume) || content.site.soundVolume < 0 || content.site.soundVolume > 1)) {
    errors.push("音效音量必须是 0 到 1 之间的数值");
  }
  if (content.site.soundVolumes !== undefined) {
    const volumes = content.site.soundVolumes;
    if (!volumes || typeof volumes !== "object" || Array.isArray(volumes)) errors.push("独立音效音量必须是对象");
    else for (const key of SOUND_VOLUME_KEYS) {
      if (volumes[key] !== undefined && (typeof volumes[key] !== "number" || !Number.isFinite(volumes[key])
        || volumes[key] < 0 || volumes[key] > 1)) errors.push(`音效音量 ${key} 必须是 0 到 1 之间的数值`);
    }
  }

  errors.push(...validateSeasonalAtmosphere(content.site.seasonalAtmosphere));

  const photoIds = new Set();
  const publicPhotoNumbers = new Set();
  let maximumPublicPhotoNumber = 0;
  for (const photo of content.photos) {
    if (!photo || typeof photo !== "object") {
      errors.push("照片记录必须是对象");
      continue;
    }
    const photoId = String(photo.id || "").trim();
    if (!photoId || photoIds.has(photoId)) errors.push(`照片编号重复或为空：${photoId || "未知"}`);
    else photoIds.add(photoId);

    if (photo.publicNumber !== undefined) {
      const publicNumber = normalizedPublicPhotoNumber(photo.publicNumber);
      if (!publicNumber) errors.push(`照片 ${photoId || "未知"} 的公开编号无效`);
      else if (publicPhotoNumbers.has(publicNumber)) errors.push(`公开编号重复：${publicNumber}`);
      else {
        publicPhotoNumbers.add(publicNumber);
        maximumPublicPhotoNumber = Math.max(maximumPublicPhotoNumber, publicNumber);
      }
    }


    const latitudeValue = String(photo.latitude ?? "").trim();
    const longitudeValue = String(photo.longitude ?? "").trim();
    if (latitudeValue || longitudeValue) {
      const latitude = Number(latitudeValue);
      const longitude = Number(longitudeValue);
      if (!latitudeValue || !longitudeValue) errors.push(`照片 ${photoId || "未知"} 的经纬度必须同时填写`);
      else {
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) errors.push(`照片 ${photoId || "未知"} 的纬度无效`);
        if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) errors.push(`照片 ${photoId || "未知"} 的经度无效`);
      }
    }
  }

  if (!content.collections.length) errors.push("至少需要一个分类");

  const collectionIds = new Set();
  for (const collection of content.collections) {
    if (!collection || typeof collection !== "object") {
      errors.push("分类记录必须是对象");
      continue;
    }

    const collectionId = String(collection.id || "").trim();
    if (!collectionId || collectionIds.has(collectionId)) errors.push(`分类编号重复或为空：${collectionId || "未知"}`);
    else collectionIds.add(collectionId);
    if ("slug" in collection) errors.push(`分类 ${collectionId || "未知"} 仍包含已移除字段 slug`);
    if (collection.entryStyle !== undefined && !isCollectionEntryStyle(collection.entryStyle)) {
      errors.push(`分类 ${collectionId || "未知"} 的入口样式无效：${collection.entryStyle}`);
    }
    errors.push(...validateInkBloomConfig(collection.entryInkBloom, `分类 ${collectionId || "未知"} 的入口墨迹显影`));

    if (!Array.isArray(collection.photoIds)) {
      errors.push(`分类 ${collectionId || "未知"} 的照片列表格式错误`);
      continue;
    }
    if (!Array.isArray(collection.exhibits)) {
      errors.push(`分类 ${collectionId || "未知"} 的章节格式错误`);
      continue;
    }

    const collectionPhotoIds = new Set();
    for (const photoId of collection.photoIds) {
      if (collectionPhotoIds.has(photoId)) errors.push(`分类 ${collectionId} 重复引用照片 ${photoId}`);
      collectionPhotoIds.add(photoId);
      if (!photoIds.has(photoId)) errors.push(`分类 ${collectionId} 引用了不存在的照片 ${photoId}`);
    }

    if (content.photos.length && !photoIds.has(collection.coverPhotoId)) {
      errors.push(`分类 ${collectionId} 的封面照片不存在：${collection.coverPhotoId || "未设置"}`);
    }
    if (collection.coverPhotoId && !collectionPhotoIds.has(collection.coverPhotoId)) {
      errors.push(`分类 ${collectionId} 的封面照片未同步到照片列表`);
    }
    if (collection.washiBackPhotoId !== undefined) {
      const washiBackPhotoId = String(collection.washiBackPhotoId || "").trim();
      if (washiBackPhotoId && !photoIds.has(washiBackPhotoId)) {
        errors.push(`分类 ${collectionId} 的和纸底片照片不存在：${washiBackPhotoId}`);
      }
    }
    if (collection.washiInkMode !== undefined && !isWashiInkMode(collection.washiInkMode)) {
      errors.push(`分类 ${collectionId} 的和纸文字配色模式无效：${collection.washiInkMode}`);
    }

    const exhibitIds = new Set();
    for (const exhibit of collection.exhibits) {
      if (!exhibit || typeof exhibit !== "object") {
        errors.push(`分类 ${collectionId} 包含无效章节记录`);
        continue;
      }
      const exhibitId = String(exhibit.id || "").trim();
      if (!exhibitId || exhibitIds.has(exhibitId)) errors.push(`分类 ${collectionId} 的章节编号重复或为空：${exhibitId || "未知"}`);
      else exhibitIds.add(exhibitId);
      if ("groupBy" in exhibit) errors.push(`章节 ${exhibitId || "未知"} 仍包含已移除字段 groupBy`);
      if (exhibit.weatherEffect !== undefined && !isExhibitWeather(exhibit.weatherEffect)) {
        errors.push(`章节 ${exhibitId || "未知"} 的特殊天气设置无效：${exhibit.weatherEffect}`);
      }

      if (!Array.isArray(exhibit.works)) {
        errors.push(`章节 ${exhibitId || "未知"} 缺少照片列表`);
        continue;
      }

      const workIds = new Set();
      for (const photoId of exhibit.works) {
        if (workIds.has(photoId)) errors.push(`章节 ${exhibitId} 重复引用照片 ${photoId}`);
        workIds.add(photoId);
        if (!photoIds.has(photoId)) errors.push(`章节 ${exhibitId} 引用了不存在的照片 ${photoId}`);
        if (!collectionPhotoIds.has(photoId)) errors.push(`章节 ${exhibitId} 的照片 ${photoId} 未同步到所属分类`);
      }

      if (exhibit.photoGroups !== undefined && !Array.isArray(exhibit.photoGroups)) {
        errors.push(`章节 ${exhibitId} 的关联组格式错误`);
        continue;
      }

      const relatedGroupIds = new Set();
      const groupedPhotoIds = new Set();
      for (const group of exhibit.photoGroups || []) {
        if (!group || typeof group !== "object") {
          errors.push(`章节 ${exhibitId} 包含无效关联组`);
          continue;
        }

        const groupId = String(group.id || "").trim();
        if (!groupId || relatedGroupIds.has(groupId)) errors.push(`章节 ${exhibitId} 的关联组编号重复或为空：${groupId || "未知"}`);
        else relatedGroupIds.add(groupId);

        if (!relatedGroupLayouts.has(group.layout || "auto")) errors.push(`关联组 ${groupId || "未知"} 使用了无效布局：${group.layout}`);
        if (!Array.isArray(group.photoIds) || group.photoIds.length < 2 || group.photoIds.length > 6) {
          errors.push(`关联组 ${groupId || "未知"} 必须包含 2 至 6 张照片`);
          continue;
        }

        const localPhotoIds = new Set();
        for (const photoId of group.photoIds) {
          if (localPhotoIds.has(photoId)) errors.push(`关联组 ${groupId} 重复引用照片 ${photoId}`);
          localPhotoIds.add(photoId);
          if (!workIds.has(photoId)) errors.push(`关联组 ${groupId} 的照片 ${photoId} 不在当前章节中`);
          if (groupedPhotoIds.has(photoId)) errors.push(`章节 ${exhibitId} 的照片 ${photoId} 同时属于多个关联组`);
          groupedPhotoIds.add(photoId);
        }
      }
    }

    const expectedPhotoIds = [...new Set([collection.coverPhotoId, ...chapterPhotoIds(collection)].filter(Boolean))];
    const photoIdsAreSynchronized = expectedPhotoIds.length === collection.photoIds.length
      && expectedPhotoIds.every((photoId, index) => collection.photoIds[index] === photoId);
    if (!photoIdsAreSynchronized) errors.push(`分类 ${collectionId || "未知"} 的照片列表未与封面和章节顺序同步`);
  }

  const defaultCollectionId = String(content.site?.defaultCollectionId || "").trim();
  if (!defaultCollectionId || !collectionIds.has(defaultCollectionId)) {
    errors.push(`默认分类不存在：${defaultCollectionId || "未设置"}`);
  }

  const heroCoverPreset = String(content.site?.heroCoverPreset || DEFAULT_HERO_COVER_PRESET).trim();
  if (!isHeroCoverPreset(heroCoverPreset)) errors.push(`首页封面样式无效：${heroCoverPreset || "未设置"}`);
  const heroPhotoId = String(content.site?.heroPhotoId || "").trim();
  if (heroPhotoId && !photoIds.has(heroPhotoId)) errors.push(`首页主封面照片不存在：${heroPhotoId}`);

  const nextPublicPhotoNumber = normalizedPublicPhotoNumber(content.site?.nextPublicPhotoNumber);
  if (!nextPublicPhotoNumber || nextPublicPhotoNumber <= maximumPublicPhotoNumber) {
    errors.push("下一个公开编号必须大于所有已分配的公开编号");
  }
  for (const photoId of publicPhotoIds(content, publishedCollections(content))) {
    const photo = content.photos.find((item) => item.id === photoId);
    if (!normalizedPublicPhotoNumber(photo?.publicNumber)) errors.push(`公开照片 ${photoId} 缺少稳定公开编号`);
  }

  const musicCollectionIds = new Set();
  const pendingCoverTrackChecks = [];
  if (content.musicCollections !== undefined) {
    if (!Array.isArray(content.musicCollections)) {
      errors.push("音乐合集必须是数组");
    } else {
      for (const collection of content.musicCollections) {
        if (!collection || typeof collection !== "object") {
          errors.push("音乐合集记录必须是对象");
          continue;
        }
        const collectionId = String(collection.id || "").trim();
        if (!collectionId || musicCollectionIds.has(collectionId)) {
          errors.push(`音乐合集编号重复或为空：${collectionId || "未知"}`);
        } else {
          musicCollectionIds.add(collectionId);
        }
        const title = String(collection.title || "").trim();
        if (!title) {
          errors.push(`音乐合集 ${collectionId || "未知"} 缺少名称`);
        }
        const coverTrackId = String(collection.coverTrackId || "").trim();
        if (coverTrackId) {
          pendingCoverTrackChecks.push({ collectionId, label: collectionId || title || "未知", coverTrackId });
        }
      }
    }
  }

  const musicTrackCollectionMap = new Map();
  if (content.musicTracks !== undefined) {
    if (!Array.isArray(content.musicTracks)) {
      errors.push("音乐曲目必须是数组");
    } else {
      for (const track of content.musicTracks) {
        if (!track || typeof track !== "object") continue;
        const trackId = String(track.id || "").trim();
        const collectionId = String(track.collectionId || "").trim();
        if (trackId) musicTrackCollectionMap.set(trackId, collectionId);
        if (collectionId && !musicCollectionIds.has(collectionId)) {
          errors.push(`音乐曲目 ${track.title || trackId || "未知"} 所属合集不存在：${collectionId}`);
        }
      }
    }
  }

  for (const { collectionId, label, coverTrackId } of pendingCoverTrackChecks) {
    if (!collectionId || !musicTrackCollectionMap.has(coverTrackId) || musicTrackCollectionMap.get(coverTrackId) !== collectionId) {
      errors.push(`音乐合集 ${label} 的封面曲目不存在或不属于该合集：${coverTrackId}`);
    }
  }

  return errors;
}
