import { ArrowLeft, ArrowRight } from "@phosphor-icons/react";
import { resolveExhibitLayout } from "../../../../exhibit-layout";
import {
  buildExhibitStoryBlocks,
  latestPhotoDate,
  localizedField,
  localizedName,
  publicPhotoTitle,
} from "../../../photo-utils";
import { CoverDraftingCorners, DeferredImage } from "../../../shared-components";
import { ChapterNavigation } from "./ChapterNavigation.jsx";
import { ExhibitNote } from "./ExhibitNote.jsx";
import { RelatedPhotoGroup } from "./RelatedPhotoGroup.jsx";
import { WorkCard } from "./WorkCard.jsx";
import { chapterAnchorId, collectionWorkMaxHeight } from "../utils/collection-model.js";

export function CollectionPage({ collection, collectionIndex, collectionCount, photoMap, onOpen, onSocialOpen, onResume, resumeTarget, language, publicNumberMap }) {
  const workMaxHeightVh = collectionWorkMaxHeight(collection.density);
  const cover = photoMap.get(collection.coverPhotoId) || photoMap.get(collection.photoIds[0]);
  const coverPublicNumber = cover ? publicNumberMap.get(cover.id) || "—" : "—";
  const coverDisplayTitle = cover ? publicPhotoTitle(cover, language, coverPublicNumber) : "";
  const titleLines = localizedField(collection, "title", language).split("\n");
  const introLines = localizedField(collection, "intro", language).split("\n");
  const categoryId = `category-${collection.id}`;

  return (
    <main className={`collection-page density-${collection.density || "standard"}`}>
      <header className="collection-hero" id={categoryId} data-category-id={collection.id} aria-labelledby={`${categoryId}-title`}>
        <div className="collection-hero__copy reveal">
          <a className="back-link" href="#/collections"><ArrowLeft size={17} weight="thin" /><span>{language === "zh" ? "返回作品集" : "作品集へ戻る"}</span></a>
          <p className="collection-hero__ordinal">COLLECTION {String(collectionIndex + 1).padStart(2, "0")} / {String(collectionCount).padStart(2, "0")}</p>
          <p className="collection-hero__eyebrow">{collection.eyebrow}</p>
          <h1 id={`${categoryId}-title`} lang={language === "zh" ? "zh-CN" : "ja"}>
            {titleLines.map((line, index) => <span key={`${line}-${index}`}>{line}{index < titleLines.length - 1 && <br />}</span>)}
          </h1>
          <p className="collection-hero__english">{collection.titleEn}</p>
          <p className="collection-hero__intro" lang={language === "zh" ? "zh-CN" : "ja"}>
            {introLines.map((line, index) => <span key={`${line}-${index}`}>{line}{index < introLines.length - 1 && <br />}</span>)}
          </p>
          {resumeTarget?.collection.id === collection.id && (
            <button type="button" className="continue-viewing" onClick={onResume}>
              <span>
                <b>{language === "zh" ? "继续观看" : "続きを見る"}</b>
                <small>
                  {resumeTarget.exhibit ? `${localizedName(resumeTarget.exhibit, language)} · ` : ""}
                  PHOTO {resumeTarget.publicNumber}
                </small>
              </span>
              <ArrowRight size={18} weight="thin" />
            </button>
          )}
        </div>

        {cover && (
          <div className="collection-hero__image cover-drafting-frame reveal">
            <CoverDraftingCorners />
            <button
              type="button"
              className="cover-drafting-frame__media"
              onClick={() => onOpen(cover.id)}
              aria-label={`全屏查看作品 ${coverPublicNumber}：${coverDisplayTitle}`}
            >
              <DeferredImage src={cover.src} alt={cover.alt || coverDisplayTitle} fetchPriority="high" />
            </button>
          </div>
        )}

        <dl className="collection-hero__facts reveal">
          <div><dt>STATUS</dt><dd>{localizedField(collection, "statusLabel", language)}<br />{collection.statusLabelEn}</dd></div>
          <div><dt>FOCUS</dt><dd>{collection.focus || "—"}</dd></div>
          <div><dt>UPDATED</dt><dd>{latestPhotoDate(collection, photoMap)}</dd></div>
          <div><dt>VOLUME</dt><dd>{collection.photoIds.length} PHOTOGRAPHS</dd></div>
        </dl>
      </header>

      <div className={`collection-body ${collection.exhibits.length > 1 ? "" : "collection-body--single"}`}>
        <ChapterNavigation collection={collection} language={language} />

        <div className="collection-story">
          {collection.exhibits.map((exhibit, exhibitIndex) => {
            const resolvedLayout = resolveExhibitLayout(exhibit);
            const storyBlocks = buildExhibitStoryBlocks(exhibit);
            const hasRelatedGroups = storyBlocks.some((block) => block.type === "group");
            return (
              <section
                className={`exhibit exhibit--layout-${resolvedLayout}${hasRelatedGroups ? " exhibit--has-related-groups" : ""}`}
                id={`exhibit-${collection.id}-${exhibit.id}`}
                data-exhibit-index={exhibitIndex}
                data-exhibit-id={exhibit.id}
                key={exhibit.id}
                aria-labelledby={`exhibit-title-${collection.id}-${exhibit.id}`}
              >
                <header
                  className="exhibit__heading reveal"
                  id={chapterAnchorId(collection.id, exhibit.id)}
                  data-exhibit-id={exhibit.id}
                >
                  <span className="exhibit__sequence">{String(exhibitIndex + 1).padStart(2, "0")} / {String(collection.exhibits.length).padStart(2, "0")}</span>
                  <div>
                    <h2 id={`exhibit-title-${collection.id}-${exhibit.id}`} lang={language === "zh" ? "zh-CN" : "ja"}>{localizedName(exhibit, language)}</h2>
                    <p>{exhibit.en}</p>
                  </div>
                  <ExhibitNote exhibit={exhibit} language={language} />
                </header>
                <div className="exhibit__grid">
                  {storyBlocks.map((block, blockIndex) => {
                    const flowClass = `story-block story-block--flow-${(blockIndex % 4) + 1}`;
                    if (block.type === "group") {
                      return (
                        <RelatedPhotoGroup
                          group={block.group}
                          groupIndex={block.groupIndex}
                          photoMap={photoMap}
                          exhibit={exhibit}
                          onOpen={onOpen}
                          onSocialOpen={onSocialOpen}
                          language={language}
                          publicNumberMap={publicNumberMap}
                          cardPrefix={`${collection.id}-${exhibit.id}`}
                          priority={exhibitIndex === 0 && block.position < 2}
                          maxHeightVh={workMaxHeightVh}
                          className={flowClass}
                          key={`related-${block.group.id}`}
                        />
                      );
                    }

                    return (
                      <WorkCard
                        work={photoMap.get(block.workId)}
                        position={block.position + 1}
                        onOpen={onOpen}
                        onSocialOpen={onSocialOpen}
                        language={language}
                        publicNumber={publicNumberMap.get(block.workId) || String(block.position + 1).padStart(2, "0")}
                        cardId={`${collection.id}-${exhibit.id}-${block.workId}-${block.position}`}
                        priority={exhibitIndex === 0 && block.position < 2}
                        maxHeightVh={workMaxHeightVh}
                        className={flowClass}
                        key={`${block.workId}-${block.position}`}
                      />
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <nav className="collection-end" aria-label="分类结束导航">
        <a href="#/collections"><ArrowLeft size={18} weight="thin" /><span>{language === "zh" ? "其他作品集" : "ほかの作品集"}</span></a>
        <a href="#/archive"><span>{language === "zh" ? "全部照片" : "全写真"}</span><ArrowRight size={18} weight="thin" /></a>
      </nav>
    </main>
  );
}
