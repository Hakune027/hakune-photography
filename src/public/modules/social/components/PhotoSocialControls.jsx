import { ChatCircle, Heart, X } from "@phosphor-icons/react";
import { DeferredImage } from "../../shared/index.js";
import { usePhotoSocial } from "../hooks/usePhotoSocial.js";
import { CommentComposer } from "./CommentComposer.jsx";
import { CommentList } from "./CommentList.jsx";

export function PhotoSocialControls({
  photoId,
  language,
  open,
  onOpenChange,
  showActions = true,
  panelId = "lightbox-social-panel",
  presentation = "side",
  contextPhoto = null,
  contextTitle = "",
}) {
  const social = usePhotoSocial({ photoId, language, commentsOpen: open });

  return (
    <>
      {showActions && (
        <div className="lightbox__social-actions" data-ui-sound="select">
          <button type="button" className={`lightbox__social-button${social.summary.liked ? " is-active" : ""}`} onClick={social.toggleLike} disabled={social.likeBusy || social.loadingSummary} aria-pressed={social.summary.liked} aria-label={language === "zh" ? (social.summary.liked ? "取消点赞" : "点赞") : (social.summary.liked ? "いいねを取り消す" : "いいね")}>
            <Heart size={18} weight={social.summary.liked ? "fill" : "thin"} />
            <span>{social.summary.likeCount}</span>
          </button>
          <button type="button" className={`lightbox__social-button${open ? " is-active" : ""}`} onClick={() => onOpenChange(!open)} aria-expanded={open} aria-controls={panelId} aria-label={language === "zh" ? "查看评论" : "コメントを見る"}>
            <ChatCircle size={18} weight="thin" />
            <span>{social.summary.commentCount}</span>
          </button>
        </div>
      )}

      {open && presentation === "modal" && <button type="button" data-ui-sound="none" className="lightbox-social__backdrop" onClick={() => onOpenChange(false)} aria-label={language === "zh" ? "关闭评论" : "コメントを閉じる"} />}
      <aside id={panelId} className={`lightbox-social lightbox-social--${presentation}${open ? " is-open" : ""}`} aria-hidden={!open} inert={open ? undefined : true} role={presentation === "modal" ? "dialog" : undefined} aria-modal={presentation === "modal" ? "true" : undefined} onTouchStart={(event) => event.stopPropagation()} onTouchMove={(event) => event.stopPropagation()} onTouchEnd={(event) => event.stopPropagation()}>
        <header className="lightbox-social__header">
          <div className="lightbox-social__title-group">
            <span>COMMENTS</span>
            <b>{language === "zh" ? "照片留言" : "写真コメント"}</b>
          </div>
          <button type="button" data-ui-sound="select" className="icon-button" onClick={() => onOpenChange(false)} aria-label={language === "zh" ? "关闭评论" : "コメントを閉じる"}><X size={20} weight="thin" /></button>
        </header>

        {presentation === "modal" && contextPhoto && (
          <div className="lightbox-social__photo-context">
            <div className="lightbox-social__photo-thumb">
              <DeferredImage src={contextPhoto.thumbSrc || contextPhoto.src} alt="" decoding="async" showPlaceholder={false} />
            </div>
            <div className="lightbox-social__photo-copy">
              <span>{language === "zh" ? "正在评论" : "コメント対象"}</span>
              <b>{contextTitle || (language === "zh" ? "这张照片" : "この写真")}</b>
              <small>{contextPhoto.date || ""}</small>
            </div>
          </div>
        )}

        <CommentList
          comments={social.comments}
          loading={social.loadingComments}
          deletingCommentId={social.deletingCommentId}
          language={language}
          onDelete={social.deleteOwnComment}
        />

        <CommentComposer
          language={language}
          nickname={social.nickname}
          onNicknameChange={social.setNickname}
          commentText={social.commentText}
          onCommentTextChange={social.setCommentText}
          commentBusy={social.commentBusy}
          turnstileResetKey={social.turnstileResetKey}
          onTurnstileToken={social.setTurnstileToken}
          error={social.error}
          notice={social.notice}
          onSubmit={social.submitComment}
        />
      </aside>
    </>
  );
}
