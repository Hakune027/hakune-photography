import { ChatCircle, Heart } from "@phosphor-icons/react";
import { useLazyPhotoSocialSummary } from "../hooks/useLazyPhotoSocialSummary.js";

export function PhotoSocialQuickActions({ photoId, language, onOpenComments, className = "" }) {
  const social = useLazyPhotoSocialSummary(photoId);

  const openComments = () => {
    void social.loadSummary();
    onOpenComments?.(photoId);
  };

  return (
    <div
      ref={social.targetRef}
      data-ui-sound="select"
      className={`photo-social-quick${className ? ` ${className}` : ""}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button type="button" className={social.summary?.liked ? "is-active" : ""} onClick={social.toggleLike} disabled={social.likeBusy || social.loading} aria-pressed={Boolean(social.summary?.liked)} aria-label={language === "zh" ? (social.summary?.liked ? "取消点赞" : "点赞") : (social.summary?.liked ? "いいねを取り消す" : "いいね")}>
        <Heart size={15} weight={social.summary?.liked ? "fill" : "thin"} />
        {social.summary && <span>{social.summary.likeCount}</span>}
      </button>
      <button type="button" onClick={openComments} aria-label={language === "zh" ? "查看评论" : "コメントを見る"}>
        <ChatCircle size={15} weight="thin" />
        {social.summary && <span>{social.summary.commentCount}</span>}
      </button>
    </div>
  );
}
