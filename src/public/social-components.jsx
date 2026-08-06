import { useCallback, useEffect, useRef, useState } from "react";
import { ChatCircle, Heart, PaperPlaneRight, X } from "@phosphor-icons/react";
import { deleteOwnPhotoComment, getPhotoComments, getPhotoSocial, setPhotoLiked, submitPhotoComment, TURNSTILE_SITE_KEY } from "../social-api";
import { TurnstileWidget } from "../TurnstileWidget";
import { DeferredImage } from "./shared-components";

function formatSocialDate(value, language) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}



export function PhotoSocialQuickActions({ photoId, language, onOpenComments, className = "" }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const quickActionsRef = useRef(null);
  const loadPromiseRef = useRef(null);

  useEffect(() => {
    loadPromiseRef.current = null;
    setSummary(null);
    setLoading(false);
    setLikeBusy(false);
  }, [photoId]);

  const loadSummary = useCallback(async () => {
    if (summary) return summary;
    if (loadPromiseRef.current) return loadPromiseRef.current;
    setLoading(true);
    loadPromiseRef.current = getPhotoSocial(photoId)
      .then((result) => {
        const next = {
          likeCount: Number(result.likeCount) || 0,
          commentCount: Number(result.commentCount) || 0,
          liked: Boolean(result.liked),
        };
        setSummary(next);
        return next;
      })
      .catch(() => null)
      .finally(() => {
        loadPromiseRef.current = null;
        setLoading(false);
      });
    return loadPromiseRef.current;
  }, [photoId, summary]);

  useEffect(() => {
    if (summary) return undefined;
    const element = quickActionsRef.current;
    if (!element) return undefined;

    if (!("IntersectionObserver" in window)) {
      void loadSummary();
      return undefined;
    }

    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void loadSummary();
    }, {
      rootMargin: "300px 0px",
      threshold: 0,
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [loadSummary, summary]);

  const toggleLike = async () => {
    if (likeBusy) return;
    const current = summary || await loadSummary();
    if (!current) return;
    const nextLiked = !current.liked;
    setLikeBusy(true);
    setSummary({
      ...current,
      liked: nextLiked,
      likeCount: Math.max(0, current.likeCount + (nextLiked ? 1 : -1)),
    });
    try {
      const result = await setPhotoLiked(photoId, nextLiked);
      setSummary((latest) => ({
        ...(latest || current),
        liked: Boolean(result.liked),
        likeCount: Number(result.likeCount) || 0,
      }));
    } catch {
      setSummary(current);
    } finally {
      setLikeBusy(false);
    }
  };

  const openComments = () => {
    void loadSummary();
    onOpenComments?.(photoId);
  };

  return (
    <div
      ref={quickActionsRef}
      className={`photo-social-quick${className ? ` ${className}` : ""}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button type="button" className={summary?.liked ? "is-active" : ""} onClick={toggleLike} disabled={likeBusy || loading} aria-pressed={Boolean(summary?.liked)} aria-label={language === "zh" ? (summary?.liked ? "取消点赞" : "点赞") : (summary?.liked ? "いいねを取り消す" : "いいね")}>
        <Heart size={15} weight={summary?.liked ? "fill" : "thin"} />
        {summary && <span>{summary.likeCount}</span>}
      </button>
      <button type="button" onClick={openComments} aria-label={language === "zh" ? "查看评论" : "コメントを見る"}>
        <ChatCircle size={15} weight="thin" />
        {summary && <span>{summary.commentCount}</span>}
      </button>
    </div>
  );
}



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
  const [summary, setSummary] = useState({ likeCount: 0, commentCount: 0, liked: false });
  const [comments, setComments] = useState([]);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingComments, setLoadingComments] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [nickname, setNickname] = useState(() => {
    try { return window.localStorage.getItem("hakune-comment-nickname-v1") || ""; } catch { return ""; }
  });
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoadingSummary(true);
    setError("");
    setNotice("");
    getPhotoSocial(photoId, { signal: controller.signal })
      .then((result) => setSummary({
        likeCount: Number(result.likeCount) || 0,
        commentCount: Number(result.commentCount) || 0,
        liked: Boolean(result.liked),
      }))
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(language === "zh" ? "互动服务暂时无法连接" : "リアクションサービスに接続できません");
      })
      .finally(() => setLoadingSummary(false));
    return () => controller.abort();
  }, [photoId, language]);

  useEffect(() => {
    setComments([]);
    setCommentText("");
    setDeletingCommentId("");
    setTurnstileToken("");
    setTurnstileResetKey((value) => value + 1);
    setNotice("");
    setError("");
  }, [photoId]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setLoadingComments(true);
    getPhotoComments(photoId, { signal: controller.signal })
      .then((result) => setComments(result.comments || []))
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => setLoadingComments(false));
    return () => controller.abort();
  }, [open, photoId]);

  const toggleLike = async () => {
    if (likeBusy) return;
    const nextLiked = !summary.liked;
    setLikeBusy(true);
    setError("");
    setSummary((current) => ({
      ...current,
      liked: nextLiked,
      likeCount: Math.max(0, current.likeCount + (nextLiked ? 1 : -1)),
    }));
    try {
      const result = await setPhotoLiked(photoId, nextLiked);
      setSummary((current) => ({
        ...current,
        liked: Boolean(result.liked),
        likeCount: Number(result.likeCount) || 0,
      }));
    } catch (requestError) {
      setSummary((current) => ({
        ...current,
        liked: !nextLiked,
        likeCount: Math.max(0, current.likeCount + (nextLiked ? -1 : 1)),
      }));
      setError(requestError.message);
    } finally {
      setLikeBusy(false);
    }
  };

  const deleteOwnComment = async (comment) => {
    if (!comment?.owned || deletingCommentId) return;
    const confirmed = window.confirm(language === "zh" ? "确定删除这条评论吗？删除后无法恢复。" : "このコメントを削除しますか？削除後は元に戻せません。");
    if (!confirmed) return;

    setDeletingCommentId(comment.id);
    setError("");
    setNotice("");
    try {
      const result = await deleteOwnPhotoComment(photoId, comment.id);
      setComments((current) => current.filter((item) => item.id !== comment.id));
      const nextCount = Number(result.commentCount);
      setSummary((current) => ({
        ...current,
        commentCount: Number.isFinite(nextCount) ? nextCount : Math.max(0, current.commentCount - 1),
      }));
      setNotice(language === "zh" ? "评论已删除。" : "コメントを削除しました。");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeletingCommentId("");
    }
  };

  const submitComment = async (event) => {
    event.preventDefault();
    if (commentBusy) return;
    const cleanNickname = nickname.trim();
    const cleanContent = commentText.trim();
    if (cleanNickname.length > 24) {
      setError(language === "zh" ? "昵称最多 24 个字符。" : "名前は24文字以内で入力してください。");
      return;
    }
    if (cleanContent.length < 2 || cleanContent.length > 500) {
      setError(language === "zh" ? "评论需要 2～500 个字符。" : "コメントは2～500文字で入力してください。");
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError(language === "zh" ? "请先完成人机验证。" : "先に認証を完了してください。");
      return;
    }

    setCommentBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await submitPhotoComment(photoId, {
        nickname: cleanNickname,
        content: cleanContent,
        turnstileToken,
      });
      try {
        if (cleanNickname) window.localStorage.setItem("hakune-comment-nickname-v1", cleanNickname);
        else window.localStorage.removeItem("hakune-comment-nickname-v1");
      } catch {}
      setCommentText("");
      setTurnstileToken("");
      setTurnstileResetKey((value) => value + 1);
      if (result.status === "approved") {
        const commentsResult = await getPhotoComments(photoId);
        setComments(commentsResult.comments || []);
        setSummary((current) => ({ ...current, commentCount: Number(commentsResult.commentCount) || current.commentCount + 1 }));
        setNotice(language === "zh" ? "评论已发布。" : "コメントを公開しました。");
      } else {
        setNotice(language === "zh" ? "评论已提交，审核后会公开。" : "コメントを送信しました。審査後に公開されます。");
      }
    } catch (requestError) {
      setError(requestError.message);
      setTurnstileToken("");
      setTurnstileResetKey((value) => value + 1);
    } finally {
      setCommentBusy(false);
    }
  };

  return (
    <>
      {showActions && (
        <div className="lightbox__social-actions">
          <button type="button" className={`lightbox__social-button${summary.liked ? " is-active" : ""}`} onClick={toggleLike} disabled={likeBusy || loadingSummary} aria-pressed={summary.liked} aria-label={language === "zh" ? (summary.liked ? "取消点赞" : "点赞") : (summary.liked ? "いいねを取り消す" : "いいね")}>
            <Heart size={18} weight={summary.liked ? "fill" : "thin"} />
            <span>{summary.likeCount}</span>
          </button>
          <button type="button" className={`lightbox__social-button${open ? " is-active" : ""}`} onClick={() => onOpenChange(!open)} aria-expanded={open} aria-controls={panelId} aria-label={language === "zh" ? "查看评论" : "コメントを見る"}>
            <ChatCircle size={18} weight="thin" />
            <span>{summary.commentCount}</span>
          </button>
        </div>
      )}

      {open && presentation === "modal" && <button type="button" className="lightbox-social__backdrop" onClick={() => onOpenChange(false)} aria-label={language === "zh" ? "关闭评论" : "コメントを閉じる"} />}
      <aside id={panelId} className={`lightbox-social lightbox-social--${presentation}${open ? " is-open" : ""}`} aria-hidden={!open} inert={open ? undefined : ""} role={presentation === "modal" ? "dialog" : undefined} aria-modal={presentation === "modal" ? "true" : undefined} onTouchStart={(event) => event.stopPropagation()} onTouchMove={(event) => event.stopPropagation()} onTouchEnd={(event) => event.stopPropagation()}>
        <header className="lightbox-social__header">
          <div className="lightbox-social__title-group">
            <span>COMMENTS</span>
            <b>{language === "zh" ? "照片留言" : "写真コメント"}</b>
          </div>
          <button type="button" className="icon-button" onClick={() => onOpenChange(false)} aria-label={language === "zh" ? "关闭评论" : "コメントを閉じる"}><X size={20} weight="thin" /></button>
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

        <div className="lightbox-social__content">
          <section className="lightbox-social__stream" aria-live="polite">
            {loadingComments && (
              <div className="lightbox-social__state-card">
                <p className="lightbox-social__state">{language === "zh" ? "读取评论中…" : "コメントを読み込み中…"}</p>
              </div>
            )}
            {!loadingComments && comments.length === 0 && (
              <div className="lightbox-social__state-card is-empty">
                <p className="lightbox-social__state">{language === "zh" ? "还没有公开评论。写下第一条留言吧。" : "公開コメントはまだありません。最初のメッセージを書いてみてください。"}</p>
              </div>
            )}
            <div className="lightbox-social__comments">
              {comments.map((comment) => (
                <article className="lightbox-social__comment" key={comment.id}>
                  <div className="lightbox-social__comment-body">
                    <header>
                      <b>{comment.nickname}</b>
                      <div className="lightbox-social__comment-meta">
                        <time>{formatSocialDate(comment.createdAt, language)}</time>
                        {comment.owned && (
                          <button type="button" className="lightbox-social__delete" onClick={() => deleteOwnComment(comment)} disabled={deletingCommentId === comment.id}>
                            {deletingCommentId === comment.id
                              ? (language === "zh" ? "删除中…" : "削除中…")
                              : (language === "zh" ? "删除" : "削除")}
                          </button>
                        )}
                      </div>
                    </header>
                    <p>{comment.content}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>

        <form className="lightbox-social__form" onSubmit={submitComment}>
          <div className="lightbox-social__form-header">
            <div>
              <span>{language === "zh" ? "LEAVE A NOTE" : "LEAVE A NOTE"}</span>
              <b>{language === "zh" ? "留下这一帧的感受" : "この一枚にひとこと"}</b>
            </div>
          </div>
          <div className="lightbox-social__field-grid">
            <label className="lightbox-social__field lightbox-social__field--name"><span>{language === "zh" ? "昵称（选填）" : "名前（任意）"}</span><input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={24} autoComplete="nickname" placeholder={language === "zh" ? "留空将显示为匿名" : "空欄の場合は匿名"} /></label>
            <label className="lightbox-social__field lightbox-social__field--comment"><span>{language === "zh" ? "评论" : "コメント"}</span><textarea value={commentText} onChange={(event) => setCommentText(event.target.value)} minLength={2} maxLength={500} rows={4} placeholder={language === "zh" ? "写下关于这张照片的感受" : "この写真について感じたこと"} /></label>
          </div>
          <div className="lightbox-social__form-meta">
            <div className="lightbox-social__hint">{language === "zh" ? "支持多行留言，公开后会显示在这里。" : "複数行のコメントに対応しています。公開されるとここに表示されます。"}</div>
            <div className="lightbox-social__counter">{commentText.length} / 500</div>
          </div>
          <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} language={language} onToken={setTurnstileToken} resetKey={turnstileResetKey} />
          {error && <p className="lightbox-social__message is-error">{error}</p>}
          {notice && <p className="lightbox-social__message is-success">{notice}</p>}
          <button type="submit" className="lightbox-social__submit" disabled={commentBusy}><PaperPlaneRight size={16} weight="thin" /><span>{commentBusy ? (language === "zh" ? "提交中…" : "送信中…") : (language === "zh" ? "提交评论" : "コメントを送信")}</span></button>
        </form>
      </aside>
    </>
  );
}
