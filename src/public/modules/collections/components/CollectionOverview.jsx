import { ArrowDownRight } from "@phosphor-icons/react";
import { latestPhotoDate, localizedField, publicPhotoTitle } from "../../../photo-utils";
import { collectionHref } from "../../../route-utils";
import { CoverDraftingCorners, DeferredImage, SectionIntro } from "../../../shared-components";

export function CollectionOverview({ collections, photoMap, language, publicNumberMap }) {
  return (
    <section className="collection-overview" id="collections" aria-labelledby="collections-title">
      <SectionIntro
        label={`COLLECTIONS / ${language === "zh" ? "摄影分类" : "写真分類"}`}
        title={language === "zh" ? "从一组影像开始" : "ひとつのまとまりから"}
        english="SELECTED PHOTOGRAPHIC COLLECTIONS"
        description={language === "zh" ? "每个分类收录一段独立的观看路径。选择其一，沿着章节与影像逐步展开。" : "各分類には、それぞれ異なる視線の流れが収められている。ひとつを選び、章と写真を順に辿る。"}
      />

      <ol className="collection-overview__list">
        {collections.map((collection, index) => {
          const cover = photoMap.get(collection.coverPhotoId) || photoMap.get(collection.photoIds[0]);
          const coverPublicNumber = cover ? publicNumberMap.get(cover.id) || "—" : "—";
          const coverDisplayTitle = cover ? publicPhotoTitle(cover, language, coverPublicNumber) : "";
          return (
            <li className="collection-overview__item reveal" data-category-id={collection.id} key={collection.id}>
              <div className="collection-overview__image cover-drafting-frame">
                <CoverDraftingCorners />
                <a
                  className="cover-drafting-frame__media"
                  href={collectionHref(collection)}
                >
                  {cover && <DeferredImage src={cover.src} alt={cover.alt || coverDisplayTitle} loading={index < 2 ? "eager" : "lazy"} />}
                </a>
              </div>
              <div className="collection-overview__copy">
                <p className="collection-overview__number">{String(index + 1).padStart(2, "0")} / {String(collections.length).padStart(2, "0")}</p>
                <h3 lang={language === "zh" ? "zh-CN" : "ja"}>{localizedField(collection, "title", language).replace(/\n/g, " ")}</h3>
                <p className="collection-overview__english">{collection.titleEn}</p>
                <p className="collection-overview__description" lang={language === "zh" ? "zh-CN" : "ja"}>{localizedField(collection, "intro", language).replace(/\n/g, " ")}</p>
                <dl>
                  <div><dt>UPDATED</dt><dd>{latestPhotoDate(collection, photoMap)}</dd></div>
                  <div><dt>VOLUME</dt><dd>{collection.photoIds.length} PHOTOGRAPHS</dd></div>
                </dl>
                <a className="text-link" href={collectionHref(collection)}>
                  <span>{language === "zh" ? "进入作品集" : "作品集を見る"}</span><ArrowDownRight size={18} weight="thin" />
                </a>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
