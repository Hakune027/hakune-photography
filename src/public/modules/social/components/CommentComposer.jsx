import { PaperPlaneRight } from "@phosphor-icons/react";
import { TurnstileWidget } from "./TurnstileWidget.jsx";
import { TURNSTILE_SITE_KEY } from "../services/social-service.js";

export function CommentComposer({
  language,
  nickname,
  onNicknameChange,
  commentText,
  onCommentTextChange,
  commentBusy,
  turnstileResetKey,
  onTurnstileToken,
  error,
  notice,
  onSubmit,
}) {
  return (
    <form className="lightbox-social__form" data-ui-sound="select" onSubmit={onSubmit}>
      <div className="lightbox-social__form-header">
        <div>
          <span>{language === "zh" ? "LEAVE A NOTE" : "LEAVE A NOTE"}</span>
          <b>{language === "zh" ? "留下这一帧的感受" : "この一枚にひとこと"}</b>
        </div>
      </div>
      <div className="lightbox-social__field-grid">
        <label className="lightbox-social__field lightbox-social__field--name"><span>{language === "zh" ? "昵称（选填）" : "名前（任意）"}</span><input value={nickname} onChange={(event) => onNicknameChange(event.target.value)} maxLength={24} autoComplete="nickname" placeholder={language === "zh" ? "留空将显示为匿名" : "空欄の場合は匿名"} /></label>
        <label className="lightbox-social__field lightbox-social__field--comment"><span>{language === "zh" ? "评论" : "コメント"}</span><textarea value={commentText} onChange={(event) => onCommentTextChange(event.target.value)} minLength={2} maxLength={500} rows={4} placeholder={language === "zh" ? "写下关于这张照片的感受" : "この写真について感じたこと"} /></label>
      </div>
      <div className="lightbox-social__form-meta">
        <div className="lightbox-social__hint">{language === "zh" ? "支持多行留言，公开后会显示在这里。" : "複数行のコメントに対応しています。公開されるとここに表示されます。"}</div>
        <div className="lightbox-social__counter">{commentText.length} / 500</div>
      </div>
      <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} language={language} onToken={onTurnstileToken} resetKey={turnstileResetKey} />
      {error && <p className="lightbox-social__message is-error">{error}</p>}
      {notice && <p className="lightbox-social__message is-success">{notice}</p>}
      <button type="submit" className="lightbox-social__submit" disabled={commentBusy}><PaperPlaneRight size={16} weight="thin" /><span>{commentBusy ? (language === "zh" ? "提交中…" : "送信中…") : (language === "zh" ? "提交评论" : "コメントを送信")}</span></button>
    </form>
  );
}
