import { ArrowDownRight } from "@phosphor-icons/react";
import {
  asDateTime,
  photoFeatureId,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../../photo-utils";
import { DeferredImage, PhotoDisplayDetails, SectionIntro } from "../../../shared-components";

export function RecentWorks({ works, onOpen, language, publicNumberMap }) {
  const rows = [];
  for (let index = 0; index < works.length; index += 2) rows.push(works.slice(index, index + 2));

  return (
    <section className="recent-works" id="recent" aria-labelledby="recent-title">
      <SectionIntro
        label={`RECENT FRAMES / ${language === "zh" ? "最近作品" : "最近の写真"}`}
        title={language === "zh" ? "最近留下的画面" : "最近残したフレーム"}
        english="LATEST PHOTOGRAPHS"
        description={language === "zh" ? "这里只展示少量最近作品。完整照片可以在作品集或全部照片中查看。" : "ここでは最近の写真だけを少し。すべての写真は作品集またはアーカイブから見ることができる。"}
      />
      <div className="recent-works__rows">
        {rows.map((row, rowIndex) => (
          <div
            className={`recent-row recent-row--${rowIndex % 2 === 0 ? "forward" : "reverse"}${row.length === 1 ? " recent-row--single" : ""}`}
            key={`recent-row-${rowIndex}`}
          >
            {row.map((work, itemIndex) => {
              const workIndex = rowIndex * 2 + itemIndex;
              const publicNumber = publicNumberMap.get(work.id) || String(workIndex + 1).padStart(2, "0");
              const displayTitle = publicPhotoTitle(work, language, publicNumber);
              const displayEnglish = publicPhotoEnglishTitle(work);
              return (
                <article
                  className={`recent-card recent-card--${work.shape || "portrait"} reveal`}
                  data-photo-id={work.id}
                  data-photo-feature-id={photoFeatureId(work)}
                  key={work.id}
                >
                  <button type="button" onClick={() => onOpen(work.id)} aria-label={`全屏查看作品 ${publicNumber}：${displayTitle}`}>
                    <DeferredImage src={work.src} alt={work.alt || displayTitle} loading={workIndex < 2 ? "eager" : "lazy"} />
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
        ))}
      </div>
      <a className="section-more" href="#/archive"><span>{language === "zh" ? "查看全部照片" : "すべての写真を見る"}</span><ArrowDownRight size={20} weight="thin" /></a>
    </section>
  );
}
