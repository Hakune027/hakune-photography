import { photoIntrinsicSize } from "../../../photo-utils.js";

export function recentPhotoRatio(work) {
  const { width, height } = photoIntrinsicSize(work);
  return Math.max(0.55, Math.min(2.4, width / height));
}

function isRecentWide(work) {
  return work.shape === "wide";
}

export function recentPairStyle(row) {
  if (row.length !== 2) return undefined;
  const totalRatio = row[0].ratio + row[1].ratio;
  const rawFirstShare = totalRatio > 0 ? row[0].ratio / totalRatio : 0.5;
  const firstShare = Math.max(0.32, Math.min(0.68, rawFirstShare));
  const secondShare = 1 - firstShare;
  return {
    gridTemplateColumns: `minmax(0, ${firstShare.toFixed(3)}fr) minmax(0, ${secondShare.toFixed(3)}fr)`,
  };
}

export function buildRecentRows(works) {
  const wideRows = [];
  const compactEntries = [];

  works.forEach((work, sourceIndex) => {
    const entry = {
      work,
      sourceIndex,
      ratio: recentPhotoRatio(work),
    };

    if (isRecentWide(work)) {
      wideRows.push({
        entries: [entry],
        sortKey: sourceIndex,
        firstSourceIndex: sourceIndex,
      });
    } else {
      compactEntries.push(entry);
    }
  });

  const compactRows = [];
  for (let index = 0; index < compactEntries.length; index += 2) {
    const entries = compactEntries.slice(index, index + 2);
    compactRows.push({
      entries,
      // Place a pair near the source positions it spans. This keeps a wide
      // photo visually close to its original position without letting it
      // strand the compact photo that happened to sit beside it in the list.
      sortKey: entries.reduce((sum, entry) => sum + entry.sourceIndex, 0) / entries.length,
      firstSourceIndex: entries[0].sourceIndex,
    });
  }

  const rows = [...wideRows, ...compactRows]
    .sort((a, b) => a.sortKey - b.sortKey || a.firstSourceIndex - b.firstSourceIndex)
    .map((row) => row.entries);

  let displayIndex = 0;
  return rows.map((row) => row.map((entry) => ({ ...entry, displayIndex: displayIndex++ })));
}

export function recentDisplayPhotoIds(works) {
  return buildRecentRows(works).flatMap((row) => row.map(({ work }) => work.id));
}

export function homeHeroDisplayPhotoIds(heroWork, recentWorks) {
  if (!heroWork?.id) return [];
  return [heroWork.id, ...recentDisplayPhotoIds(recentWorks).filter((id) => id !== heroWork.id)];
}
