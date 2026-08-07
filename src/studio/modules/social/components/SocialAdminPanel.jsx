import { Check, EyeSlash, Heart, ImageSquare, MagnifyingGlass, TrendUp, Trash, WarningCircle } from "@phosphor-icons/react";
import { formatLocalizedDate, localizedName } from "../../../../shared/localization.js";
import { useSocialAdminDashboard } from "../hooks/useSocialAdminDashboard.js";

export function SocialAdminPanel({ draft, language, ui }) {
  const dashboard = useSocialAdminDashboard({ draft, ui });

  const filters = [
    ["pending", ui("待审核", "審査待ち")],
    ["approved", ui("已公开", "公開済み")],
    ["hidden", ui("已隐藏", "非表示")],
    ["all", ui("全部", "すべて")],
  ];

  const statCards = [
    {
      key: "likes",
      label: ui("累计点赞", "累計いいね"),
      value: dashboard.likeStats.totals.likes,
      note: ui("全部照片获得的点赞总数", "全写真のいいね合計"),
      Icon: Heart,
    },
    {
      key: "photos",
      label: ui("获赞照片", "いいねされた写真"),
      value: dashboard.likeStats.totals.likedPhotos,
      note: ui("至少获得过一次点赞", "1件以上のいいねを獲得"),
      Icon: ImageSquare,
    },
    {
      key: "recent",
      label: ui("近 7 日新增", "直近7日"),
      value: dashboard.likeStats.totals.likesLast7Days,
      note: ui("最近一周新增点赞", "最近1週間の新規いいね"),
      Icon: TrendUp,
    },
  ];

  return (
    <div className="studio-social-view">
      <header className="studio-panel-heading">
        <div><span>LIKES & COMMENTS</span><h1>{ui("互动管理", "リアクション管理")}</h1><p>{ui("查看点赞数据并管理访客评论。管理密钥只保存在当前浏览器会话。", "いいね統計を確認し、訪問者コメントを管理します。管理キーは現在のブラウザーセッションにのみ保存されます。")}</p></div>
      </header>

      <section className="studio-social-connect">
        <label><span>API</span><input value={dashboard.apiBase} onChange={(event) => dashboard.setApiBase(event.target.value)} spellCheck="false" /></label>
        <label><span>{ui("管理密钥", "管理キー")}</span><input type="password" value={dashboard.adminToken} onChange={(event) => dashboard.setAdminToken(event.target.value)} autoComplete="off" /></label>
        <button className="studio-button studio-button--primary" type="button" onClick={dashboard.loadDashboard} disabled={dashboard.loading}>{dashboard.loading ? ui("连接中…", "接続中…") : ui("连接并读取", "接続して読み込む")}</button>
      </section>

      {dashboard.error && <p className="studio-social-error"><WarningCircle size={16} />{dashboard.error}</p>}

      {dashboard.connected && (
        <>
          <section className="studio-social-stats" aria-label={ui("点赞统计", "いいね統計")} aria-busy={dashboard.loading}>
            {statCards.map(({ key, label, value, note, Icon }) => (
              <article className="studio-social-stat" key={key}>
                <div className="studio-social-stat__icon"><Icon size={18} weight="thin" /></div>
                <div><span>{label}</span><b>{value}</b><small>{note}</small></div>
              </article>
            ))}
          </section>

          <section className="studio-social-ranking">
            <header className="studio-social-section-heading">
              <div><span>LIKE RANKING</span><h2>{ui("照片点赞排行", "写真いいねランキング")}</h2></div>
              <small>{ui("按当前累计点赞排序，最多显示 12 张。", "累計いいね順、最大12枚を表示します。")}</small>
            </header>
            {dashboard.likeStats.topPhotos.length === 0 ? (
              <div className="studio-social-ranking__empty">{ui("目前还没有点赞数据。", "まだいいねデータがありません。")}</div>
            ) : (
              <div className="studio-social-ranking__list">
                {dashboard.likeStats.topPhotos.map((entry, index) => {
                  const photo = dashboard.photoMap.get(entry.photoId);
                  const title = localizedName(photo, language);
                  const percentage = Math.max(4, Math.round((entry.likeCount / dashboard.maximumLikeCount) * 100));
                  return (
                    <article className="studio-social-rank" key={entry.photoId}>
                      <span className="studio-social-rank__number">{String(index + 1).padStart(2, "0")}</span>
                      <div className="studio-social-rank__photo">
                        {photo ? <img src={photo.thumbSrc || photo.src} alt="" /> : <span aria-hidden="true" />}
                      </div>
                      <div className="studio-social-rank__copy">
                        <div><b>{title || entry.photoId}</b><small>PHOTO {entry.photoId}</small></div>
                        <div className="studio-social-rank__bar"><i style={{ width: `${percentage}%` }} /></div>
                      </div>
                      <strong><Heart size={14} weight="fill" />{entry.likeCount}</strong>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      <section className="studio-social-toolbar">
        <div className="studio-social-filters" role="group" aria-label={ui("评论状态", "コメント状態")}>
          {filters.map(([value, label]) => <button type="button" className={dashboard.status === value ? "is-active" : ""} onClick={() => dashboard.setStatus(value)} key={value}><span>{label}</span><b>{dashboard.counts[value] || 0}</b></button>)}
        </div>
        <form onSubmit={(event) => { event.preventDefault(); dashboard.loadDashboard(); }} className="studio-social-search">
          <MagnifyingGlass size={16} /><input value={dashboard.query} onChange={(event) => dashboard.setQuery(event.target.value)} placeholder={ui("搜索昵称、内容或照片编号", "名前・本文・写真番号を検索")} /><button type="submit">{ui("搜索", "検索")}</button>
        </form>
      </section>

      <section className="studio-social-list" aria-busy={dashboard.loading}>
        {!dashboard.loading && dashboard.connected && dashboard.comments.length === 0 && <div className="studio-social-empty"><p>{ui("当前筛选下没有评论。", "この条件に該当するコメントはありません。")}</p></div>}
        {dashboard.comments.map((comment) => {
          const photo = dashboard.photoMap.get(comment.photoId);
          const title = localizedName(photo, language);
          return (
            <article className={`studio-social-comment is-${comment.status}`} key={comment.id}>
              <div className="studio-social-comment__photo">
                {photo && <img src={photo.thumbSrc || photo.src} alt="" />}
                <span><b>{title || comment.photoId}</b><small>PHOTO {comment.photoId}</small></span>
              </div>
              <div className="studio-social-comment__body">
                <header><b>{comment.nickname}</b><time>{formatLocalizedDate(comment.createdAt, language, { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }, "—", true)}</time></header>
                <p>{comment.content}</p>
              </div>
              <div className="studio-social-comment__actions">
                {comment.status !== "approved" && <button type="button" onClick={() => dashboard.changeStatus(comment.id, "approved")}><Check size={15} />{ui("公开", "公開")}</button>}
                {comment.status !== "hidden" && <button type="button" onClick={() => dashboard.changeStatus(comment.id, "hidden")}><EyeSlash size={15} />{ui("隐藏", "非表示")}</button>}
                <button type="button" className="is-danger" onClick={() => dashboard.removeComment(comment.id)}><Trash size={15} />{ui("删除", "削除")}</button>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
