export const EMPTY_LIKE_STATS = Object.freeze({
  totals: Object.freeze({ likes: 0, likedPhotos: 0, likesLast7Days: 0 }),
  topPhotos: Object.freeze([]),
});

export const EMPTY_COMMENT_COUNTS = Object.freeze({
  pending: 0,
  approved: 0,
  hidden: 0,
  all: 0,
});

export function normalizeLikeStats(value = {}) {
  return {
    totals: {
      likes: Number(value.totals?.likes || 0),
      likedPhotos: Number(value.totals?.likedPhotos || 0),
      likesLast7Days: Number(value.totals?.likesLast7Days || 0),
    },
    topPhotos: Array.isArray(value.topPhotos) ? value.topPhotos : [],
  };
}

export function normalizeCommentCounts(value = {}) {
  return {
    pending: Number(value.pending || 0),
    approved: Number(value.approved || 0),
    hidden: Number(value.hidden || 0),
    all: Number(value.all || 0),
  };
}
