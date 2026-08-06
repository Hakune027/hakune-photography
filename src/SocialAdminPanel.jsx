import { useEffect, useMemo, useState } from "react";
import { Check, EyeSlash, MagnifyingGlass, Trash, WarningCircle } from "@phosphor-icons/react";
import { deleteAdminComment, getAdminComments, SOCIAL_API_BASE, updateAdminComment } from "./social-api";

function formatDate(value, language) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(language === "ja" ? "ja-JP" : "zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function SocialAdminPanel({ draft, language, ui }) {
  const [apiBase, setApiBase] = useState(() => {
    try { return window.localStorage.getItem("hakune-social-admin-api") || SOCIAL_API_BASE; } catch { return SOCIAL_API_BASE; }
  });
  const [adminToken, setAdminToken] = useState(() => {
    try { return window.sessionStorage.getItem("hakune-social-admin-token") || ""; } catch { return ""; }
  });
  const [status, setStatus] = useState("pending");
  const [query, setQuery] = useState("");
  const [comments, setComments] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, hidden: 0, all: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);

  const photoMap = useMemo(() => new Map((draft.photos || []).map((photo) => [photo.id, photo])), [draft.photos]);

  const loadComments = async () => {
    if (!adminToken.trim()) {
      setError(ui("请输入 Worker 管理密钥。", "Worker の管理キーを入力してください。"));
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await getAdminComments({ status, query }, {
        apiBase,
        adminToken: adminToken.trim(),
      });
      setComments(result.comments || []);
      setCounts(result.counts || { pending: 0, approved: 0, hidden: 0, all: 0 });
      setConnected(true);
      try {
        window.localStorage.setItem("hakune-social-admin-api", apiBase);
        window.sessionStorage.setItem("hakune-social-admin-token", adminToken.trim());
      } catch {
        // Session storage is optional; the current connection remains active.
      }
    } catch (loadError) {
      setConnected(false);
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (connected) loadComments();
  }, [status]);

  const changeStatus = async (commentId, nextStatus) => {
    setError("");
    try {
      await updateAdminComment(commentId, nextStatus, { apiBase, adminToken: adminToken.trim() });
      await loadComments();
    } catch (updateError) {
      setError(updateError.message);
    }
  };

  const removeComment = async (commentId) => {
    if (!window.confirm(ui("确定永久删除这条评论吗？", "このコメントを完全に削除しますか？"))) return;
    setError("");
    try {
      await deleteAdminComment(commentId, { apiBase, adminToken: adminToken.trim() });
      await loadComments();
    } catch (deleteError) {
      setError(deleteError.message);
    }
  };

  const filters = [
    ["pending", ui("待审核", "審査待ち")],
    ["approved", ui("已公开", "公開済み")],
    ["hidden", ui("已隐藏", "非表示")],
    ["all", ui("全部", "すべて")],
  ];

  return (
    <div className="studio-social-view">
      <header className="studio-panel-heading">
        <div><span>LIKES & COMMENTS</span><h1>{ui("互动管理", "リアクション管理")}</h1><p>{ui("审核访客评论；点赞不需要人工处理。管理密钥只保存在当前浏览器会话。", "訪問者コメントを審査します。いいねは自動で処理され、管理キーは現在のブラウザーセッションにのみ保存されます。")}</p></div>
      </header>

      <section className="studio-social-connect">
        <label><span>API</span><input value={apiBase} onChange={(event) => setApiBase(event.target.value)} spellCheck="false" /></label>
        <label><span>{ui("管理密钥", "管理キー")}</span><input type="password" value={adminToken} onChange={(event) => setAdminToken(event.target.value)} autoComplete="off" /></label>
        <button className="studio-button studio-button--primary" type="button" onClick={loadComments} disabled={loading}>{loading ? ui("连接中…", "接続中…") : ui("连接并读取", "接続して読み込む")}</button>
      </section>

      {error && <p className="studio-social-error"><WarningCircle size={16} />{error}</p>}

      <section className="studio-social-toolbar">
        <div className="studio-social-filters" role="group" aria-label={ui("评论状态", "コメント状態")}>
          {filters.map(([value, label]) => <button type="button" className={status === value ? "is-active" : ""} onClick={() => setStatus(value)} key={value}><span>{label}</span><b>{counts[value] || 0}</b></button>)}
        </div>
        <form onSubmit={(event) => { event.preventDefault(); loadComments(); }} className="studio-social-search">
          <MagnifyingGlass size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={ui("搜索昵称、内容或照片编号", "名前・本文・写真番号を検索")} /><button type="submit">{ui("搜索", "検索")}</button>
        </form>
      </section>

      <section className="studio-social-list" aria-busy={loading}>
        {!loading && connected && comments.length === 0 && <div className="studio-social-empty"><p>{ui("当前筛选下没有评论。", "この条件に該当するコメントはありません。")}</p></div>}
        {comments.map((comment) => {
          const photo = photoMap.get(comment.photoId);
          const title = language === "ja" ? photo?.ja || photo?.zh : photo?.zh || photo?.ja;
          return (
            <article className={`studio-social-comment is-${comment.status}`} key={comment.id}>
              <div className="studio-social-comment__photo">
                {photo && <img src={photo.thumbSrc || photo.src} alt="" />}
                <span><b>{title || comment.photoId}</b><small>PHOTO {comment.photoId}</small></span>
              </div>
              <div className="studio-social-comment__body">
                <header><b>{comment.nickname}</b><time>{formatDate(comment.createdAt, language)}</time></header>
                <p>{comment.content}</p>
              </div>
              <div className="studio-social-comment__actions">
                {comment.status !== "approved" && <button type="button" onClick={() => changeStatus(comment.id, "approved")}><Check size={15} />{ui("公开", "公開")}</button>}
                {comment.status !== "hidden" && <button type="button" onClick={() => changeStatus(comment.id, "hidden")}><EyeSlash size={15} />{ui("隐藏", "非表示")}</button>}
                <button type="button" className="is-danger" onClick={() => removeComment(comment.id)}><Trash size={15} />{ui("删除", "削除")}</button>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
