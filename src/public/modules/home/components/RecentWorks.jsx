import { ArrowDownRight } from "@phosphor-icons/react";
import {
  asDateTime,
  photoFeatureId,
  photoIntrinsicSize,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../../photo-utils";
import { DeferredImage, PhotoDisplayDetails, SectionIntro } from "../../../shared-components";

function recentPhotoRatio(work) {
  const { width, height } = photoIntrinsicSize(work);
  return Math.max(0.55, Math.min(2.4, width / height));
}

function isRecentWide(work) {
  return work.shape === "wide";
}

function recentPairStyle(row) {
  if (row.length !== 2) return undefined;
  const totalRatio = row[0].ratio + row[1].ratio;
  const rawFirstShare = totalRatio > 0 ? row[0].ratio / totalRatio : 0.5;
  const firstShare = Math.max(0.32, Math.min(0.68, rawFirstShare));
  const secondShare = 1 - firstShare;
  return {
    gridTemplateColumns: `minmax(0, ${firstShare.toFixed(3)}fr) minmax(0, ${secondShare.toFixed(3)}fr)`,
  };
}

function buildRecentRows(works) {
  const wideRows = [];
  const compactEntries = [];

  works.forEach((work, sourceIndex) => {
    const entry = {
      work,
      sourceIndex,
      ratio: recentPhotoRatio(work),
    };

    if (isRecentWide(work)) {
      wideRows.push({
        entries: [entry],
        sortKey: sourceIndex,
        firstSourceIndex: sourceIndex,
      });
    } else {
      compactEntries.push(entry);
    }
  });

  const compactRows = [];
  for (let index = 0; index < compactEntries.length; index += 2) {
    const entries = compactEntries.slice(index, index + 2);
    compactRows.push({
      entries,
      // Place a pair near the source positions it spans. This keeps a wide
      // photo visually close to its original position without letting it
      // strand the compact photo that happened to sit beside it in the list.
      sortKey: entries.reduce((sum, entry) => sum + entry.sourceIndex, 0) / entries.length,
      firstSourceIndex: entries[0].sourceIndex,
    });
  }

  const rows = [...wideRows, ...compactRows]
    .sort((a, b) => a.sortKey - b.sortKey || a.firstSourceIndex - b.firstSourceIndex)
    .map((row) => row.entries);

  let displayIndex = 0;
  return rows.map((row) => row.map((entry) => ({ ...entry, displayIndex: displayIndex++ })));
}

export function RecentWorks({ works, onOpen, language, publicNumberMap }) {
  const rows = buildRecentRows(works);

  return (
    <section className="recent-works" id="recent" aria-labelledby="recent-title">
      <SectionIntro
        label={`RECENT FRAMES / ${language === "zh" ? "最近作品" : "最近の写真"}`}
        title={language === "zh" ? "最近留下的画面" : "最近残したフレーム"}
        english="LATEST PHOTOGRAPHS"
        description={language === "zh" ? "这里只展示少量最近作品。完整照片可以在作品集或全部照片中查看。" : "ここでは最近の写真だけを少し。すべての写真は作品集またはアーカイブから見ることができる。"}
      />
      <div className="recent-works__rows">
        {rows.map((row, rowIndex) => {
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
                return (
                  <article
                    className={`recent-card recent-card--${work.shape || "portrait"} reveal`}
                    data-photo-id={work.id}
                    data-photo-feature-id={photoFeatureId(work)}
                    key={work.id}
                  >
                    <button type="button" onClick={() => onOpen(work.id)} aria-label={`全屏查看作品 ${publicNumber}：${displayTitle}`}>
                      <DeferredImage src={work.src} alt={work.alt || displayTitle} loading={displayIndex < 2 ? "eager" : "lazy"} />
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
      <a className="section-more" href="#/archive"><span>{language === "zh" ? "查看全部照片" : "すべての写真を見る"}</span><ArrowDownRight size={20} weight="thin" /></a>
    </section>
  );
}
