export const EMPTY_PHOTO_SOCIAL_SUMMARY = Object.freeze({
  likeCount: 0,
  commentCount: 0,
  liked: false,
});

export function normalizePhotoSocialSummary(value = {}) {
  return {
    likeCount: Number(value.likeCount) || 0,
    commentCount: Number(value.commentCount) || 0,
    liked: Boolean(value.liked),
  };
}

export function resolvedCommentCount(value, fallback) {
  const count = Number(value);
  return Number.isFinite(count) ? count : Math.max(0, Number(fallback) || 0);
}
