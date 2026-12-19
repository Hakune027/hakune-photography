import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  asDateTime,
  isPubliclyUnnamedPhoto,
  localizedField,
  localizedName,
  photoTimestamp,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../photo-utils";
import { DeferredImage, PhotoDisplayDetails, warmPhoto } from "../shared/index.js";
import { archivePhotoMatchesQuery } from "./archive-search";

export function ArchivePage({ collections, works, onOpen, language, publicNumberMap }) {
  const hoverTimer = useRef(null);
  const cancelHover = () => clearTimeout(hoverTimer.current);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  const [filterId, setFilterId] = useState("all");
  const [sortMode, setSortMode] = useState("newest");
  const [gridDensity, setGridDensity] = useState("compact");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const visibleIds = useMemo(() => {
    if (filterId === "all") return null;
    return new Set(collections.find((collection) => collection.id === filterId)?.photoIds || []);
  }, [collections, filterId]);
  const eligibleWorks = useMemo(
    () => (visibleIds ? works.filter((work) => visibleIds.has(work.id)) : works),
    [visibleIds, works],
  );
  const filteredWorks = useMemo(() => {
    const filtered = eligibleWorks.filter((work) => archivePhotoMatchesQuery(
      work,
      publicNumberMap.get(work.id),
      deferredSearchQuery,
    ));
    return [...filtered].sort((left, right) => {
      if (sortMode === "oldest") return photoTimestamp(left) - photoTimestamp(right);
      if (sortMode === "number") return Number(publicNumberMap.get(left.id) || 0) - Number(publicNumberMap.get(right.id) || 0);
      if (sortMode === "title") return localizedName(left, language).localeCompare(localizedName(right, language), language === "zh" ? "zh-CN" : "ja");
      return photoTimestamp(right) - photoTimestamp(left);
    });
  }, [eligibleWorks, language, publicNumberMap, deferredSearchQuery, sortMode]);

  useEffect(() => {
    if (filterId !== "all" && !collections.some((collection) => collection.id === filterId)) setFilterId("all");
  }, [collections, filterId]);


  return (
    <main className="archive-page" data-ui-sound="select">
      <header className="section-intro archive-page__intro reveal">
        <p className="section-label">ARCHIVE / {language === "zh" ? "全部照片" : "全写真"}</p>
        <div>
          <h1 lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? "影像索引" : "写真索引"}</h1>
          <span>COMPLETE PHOTOGRAPHIC INDEX</span>
        </div>
        <p>{language === "zh" ? "用于快速查找的完整照片网格。点击任意照片即可查看标题与完整拍摄参数。" : "すべての写真を素早く探すための一覧。写真を開くとタイトルと撮影情報を確認できる。"}</p>
      </header>

      <div className="archive-filter archive-index-bar reveal" data-weather-surface="top" role="group" aria-label={language === "zh" ? "照片分类筛选" : "写真分類フィルター"}>
        <button type="button" aria-pressed={filterId === "all"} onClick={() => setFilterId("all")}>{language === "zh" ? "全部" : "すべて"}<small>{works.length}</small></button>
        {collections.map((collection) => (
          <button type="button" aria-pressed={filterId === collection.id} onClick={() => setFilterId(collection.id)} key={collection.id}>
            {localizedField(collection, "title", language).replace(/\n/g, " ")}<small>{collection.photoIds.length}</small>
          </button>
        ))}
      </div>

      <div className="archive-controls archive-index-bar reveal" aria-label={language === "zh" ? "照片搜索与排列设置" : "写真の検索と並び設定"}>
        <span>{searchQuery.trim()
          ? (language === "zh" ? `${filteredWorks.length} / ${eligibleWorks.length} 张照片` : `${filteredWorks.length} / ${eligibleWorks.length} 枚`)
          : (language === "zh" ? `${filteredWorks.length} 张照片` : `${filteredWorks.length} 枚`)}</span>
        <label className="archive-search">
          <span>{language === "zh" ? "搜索" : "検索"}</span>
          <span className="archive-search__field" data-weather-surface="bottom">
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={language === "zh" ? "编号、标题、地点或标签" : "番号・題名・場所・タグ"}
              aria-label={language === "zh" ? "搜索全部照片" : "全写真を検索"}
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery("")} aria-label={language === "zh" ? "清空搜索" : "検索をクリア"}>
                ×
              </button>
            )}
          </span>
        </label>
        <label>
          <span>{language === "zh" ? "排序" : "並び順"}</span>
          <select value={sortMode} data-weather-surface="top" onChange={(event) => setSortMode(event.target.value)}>
            <option value="newest">{language === "zh" ? "拍摄时间 · 新到旧" : "撮影日 · 新しい順"}</option>
            <option value="oldest">{language === "zh" ? "拍摄时间 · 旧到新" : "撮影日 · 古い順"}</option>
            <option value="number">{language === "zh" ? "公开序号" : "公開番号"}</option>
            <option value="title">{language === "zh" ? "标题" : "タイトル"}</option>
          </select>
        </label>
        <div className="archive-density" data-weather-surface="top" role="group" aria-label={language === "zh" ? "照片大小" : "写真サイズ"}>
          <button type="button" aria-pressed={gridDensity === "large"} onClick={() => setGridDensity("large")}>{language === "zh" ? "大图" : "大"}</button>
          <button type="button" aria-pressed={gridDensity === "compact"} onClick={() => setGridDensity("compact")}>{language === "zh" ? "小图" : "小"}</button>
          <button type="button" aria-pressed={gridDensity === "dense"} onClick={() => setGridDensity("dense")}>{language === "zh" ? "密集" : "密"}</button>
        </div>
      </div>

      {filteredWorks.length > 0 && <div className={`archive-grid is-${gridDensity}`} key={`${filterId}-${sortMode}-${gridDensity}`}>
        {filteredWorks.map((work, index) => {
          const publicNumber = publicNumberMap.get(work.id) || String(index + 1).padStart(2, "0");
          const unnamed = isPubliclyUnnamedPhoto(work);
          const displayTitle = publicPhotoTitle(work, language, publicNumber);
          const displayEnglish = publicPhotoEnglishTitle(work);
          return (
          <article
            className="archive-card"
            data-photo-id={work.id}
            style={{ "--archive-delay": `${Math.min(index, 8) * 34}ms` }}
            key={work.id}
          >
            <button type="button" data-ui-sound="none" data-weather-surface="top"
              onPointerEnter={event => {
                cancelHover();
                if (event.pointerType === "mouse") hoverTimer.current = setTimeout(() => warmPhoto(work.src), 300);
              }}
              onPointerLeave={cancelHover}
              onPointerDown={() => { cancelHover(); warmPhoto(work.src, "high"); }}
              onClick={() => onOpen(work.id)}
              aria-label={language === "ja" ? `写真 ${publicNumber} を全画面で表示：${displayTitle}` : `全屏查看作品 ${publicNumber}：${displayTitle}`}>
              <DeferredImage
                src={work.thumbSrc || work.src}
                alt={work.alt || displayTitle}
                loading={index < 15 ? "eager" : "lazy"}
                fetchPriority={index < 5 ? "high" : "auto"}
                decoding="async"
                showPlaceholder={false}
              />
            </button>
            <div className={`archive-card__meta${unnamed ? " is-unnamed" : ""}`}>
              <div className="archive-card__topline">
                <span>{publicNumber}</span>
                <time dateTime={asDateTime(work.date)}>{work.date}</time>
              </div>
              <div className={`archive-card__title${unnamed ? " is-empty" : ""}`} aria-hidden={unnamed ? "true" : undefined}>
                {!unnamed && <b lang={language === "zh" ? "zh-CN" : "ja"}>{displayTitle}</b>}
                {!unnamed && displayEnglish && <small>{displayEnglish}</small>}
              </div>
            </div>
            <div className="archive-card__details-slot">
              <PhotoDisplayDetails photo={work} language={language} compact />
            </div>
          </article>
          );
        })}
      </div>}
      {filteredWorks.length === 0 && (
        <div className="archive-empty" role="status">
          <span>NO MATCHES</span>
          <p>{language === "zh" ? "没有找到符合条件的照片。" : "条件に一致する写真がありません。"}</p>
          {searchQuery && <button type="button" onClick={() => setSearchQuery("")}>{language === "zh" ? "清空搜索" : "検索をクリア"}</button>}
        </div>
      )}
    </main>
  );
}
