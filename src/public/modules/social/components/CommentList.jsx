import { formatLocalizedDate } from "../../../../shared/localization.js";

export function CommentList({
  comments,
  loading,
  deletingCommentId,
  language,
  onDelete,
}) {
  return (
    <div className="lightbox-social__content">
      <section className="lightbox-social__stream" aria-live="polite">
        {loading && (
          <div className="lightbox-social__state-card">
            <p className="lightbox-social__state">{language === "zh" ? "读取评论中…" : "コメントを読み込み中…"}</p>
          </div>
        )}
        {!loading && comments.length === 0 && (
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
                    <time>{formatLocalizedDate(comment.createdAt, language, { year: "numeric", month: "2-digit", day: "2-digit" })}</time>
                    {comment.owned && (
                      <button type="button" className="lightbox-social__delete" onClick={() => onDelete(comment)} disabled={deletingCommentId === comment.id}>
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
  );
}
