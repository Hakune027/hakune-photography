import { ArrowDownRight } from "@phosphor-icons/react";
import {
  asDateTime,
  photoFeatureId,
  photoIntrinsicSize,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../../photo-utils";
import { DeferredImage, PhotoDisplayDetails, SectionIntro } from "../../shared/index.js";
import { buildRecentRows, recentPairStyle } from "../utils/recent-layout.js";

export function RecentWorks({ works, onOpen, language, publicNumberMap }) {
  const rows = buildRecentRows(works);
  const displayPhotoIds = rows.flatMap((row) => row.map(({ work }) => work.id));

  return (
    <section className="recent-works" id="recent" aria-labelledby="recent-title">
      <SectionIntro
        label={`RECENT FRAMES / ${language === "zh" ? "最近作品" : "最近の写真"}`}
        title={language === "zh" ? "最近留下的画面" : "最近残したフレーム"}
        english="LATEST PHOTOGRAPHS"
        description={language === "zh" ? "这里只展示少量最近作品。完整照片可以在作品集或全部照片中查看。" : "ここでは最近の写真だけを少し。すべての写真は作品集またはアーカイブから見ることができる。"}
      />
      <div className="recent-works__rows">
        {rows.map((row) => {
          const rowStyle = recentPairStyle(row);

          return (
            <div
              className={`recent-row${row.length === 1 ? " recent-row--single" : " recent-row--paired"}`}
              style={rowStyle}
              key={`recent-row-${row.map(({ work }) => work.id).join("-")}`}
            >
              {row.map(({ work, sourceIndex, displayIndex }) => {
                const publicNumber = publicNumberMap.get(work.id) || String(sourceIndex + 1).padStart(2, "0");
                const displayTitle = publicPhotoTitle(work, language, publicNumber);
                const displayEnglish = publicPhotoEnglishTitle(work);
                const intrinsicSize = photoIntrinsicSize(work);
                return (
                  <article
                    className={`recent-card recent-card--${work.shape || "portrait"} reveal`}
                    data-photo-id={work.id}
                    data-photo-feature-id={photoFeatureId(work)}
                    key={work.id}
                  >
                    <button type="button" data-weather-surface onClick={() => onOpen(work.id, { photoIds: displayPhotoIds, index: displayIndex })} aria-label={language === "ja" ? `写真 ${publicNumber} を全画面で表示：${displayTitle}` : `全屏查看作品 ${publicNumber}：${displayTitle}`}>
                      <DeferredImage
                        src={work.src}
                        sizes="(max-width: 760px) 100vw, 45vw"
                        alt={work.alt || displayTitle}
                        loading={displayIndex < 2 ? "eager" : "lazy"}
                        width={intrinsicSize.width}
                        height={intrinsicSize.height}
                      />
                    </button>
                    <div className="recent-card__meta">
                      <span>{publicNumber}</span>
                      <p><b lang={language === "zh" ? "zh-CN" : "ja"}>{displayTitle}</b><small>{displayEnglish}</small></p>
                      <time dateTime={asDateTime(work.date)}>{work.date}</time>
                      <PhotoDisplayDetails photo={work} language={language} />
                    </div>
                  </article>
                );
              })}
            </div>
          );
        })}
      </div>
      <a className="section-more" data-weather-surface="bottom" href="#/archive"><span>{language === "zh" ? "查看全部照片" : "すべての写真を見る"}</span><ArrowDownRight size={20} weight="thin" /></a>
    </section>
  );
}
