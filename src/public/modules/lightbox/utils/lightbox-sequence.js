export function resolveLightboxOpenSession(photoId, options, defaultIndexMap, photoMap) {
  if (Array.isArray(options?.photoIds) && options.photoIds.length > 0) {
    const validIds = options.photoIds.filter((id) => photoMap.has(id));
    if (validIds.length > 0) {
      if (
        Number.isInteger(options.index)
        && options.index >= 0
        && options.index < validIds.length
        && validIds[options.index] === photoId
      ) {
        return { photoIds: validIds, index: options.index };
      }
      const matchedIndex = validIds.indexOf(photoId);
      if (matchedIndex >= 0) {
        return { photoIds: validIds, index: matchedIndex };
      }
    }
  }

  const defaultIndex = defaultIndexMap.get(photoId);
  return defaultIndex === undefined ? null : { photoIds: null, index: defaultIndex };
}

export function resolveActiveLightboxWorks(session, defaultWorks, photoMap) {
  if (!session || !Array.isArray(session.photoIds)) return defaultWorks;
  const works = session.photoIds.map((id) => photoMap.get(id)).filter(Boolean);
  return works.length > 0 ? works : defaultWorks;
}

export function clampLightboxIndex(index, length) {
  if (index === null || index === undefined || !Number.isInteger(index) || length <= 0) return null;
  return Math.min(Math.max(0, index), length - 1);
}

export function stepLightboxSession(session, direction, length) {
  if (!session || length < 2) return session;
  const baseIndex = clampLightboxIndex(session.index, length) ?? 0;
  return {
    ...session,
    index: (baseIndex + direction + length) % length,
  };
}
