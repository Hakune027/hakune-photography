import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowLeft, ArrowRight, Circle, Square, StarFour } from "@phosphor-icons/react";
import { resolveExhibitLayout, resolveRelatedGroupLayout } from "../exhibit-layout";
import {
  asDateTime,
  buildExhibitStoryBlocks,
  isPubliclyUnnamedPhoto,
  latestPhotoDate,
  localizedAboutLabel,
  localizedField,
  localizedName,
  photoIntrinsicSize,
  photoTimestamp,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "./photo-utils";
import { collectionHref, normalizeCollectionRouteId, positionRoute, smoothScrollToSection } from "./route-utils";
import { CoverDraftingCorners, DeferredImage, PhotoDisplayDetails, SectionIntro } from "./shared-components";
import { PhotoSocialQuickActions } from "./social-components";

const spaceMarkIcons = {
  circle: Circle,
  square: Square,
  star: StarFour,
};



const heroCoverPresetIds = new Set(["editorial", "reverse", "centered", "immersive", "poster"]);



function resolveHeroCoverPreset(value) {
  return heroCoverPresetIds.has(value) ? value : "editorial";
}



export function ArchiveNavigation({ archiveName, language, route, collections, photoMap }) {
  const [collectionsMenuOpen, setCollectionsMenuOpen] = useState(false);
  const collectionsMenuOpenTimerRef = useRef(null);
  const collectionsMenuCloseTimerRef = useRef(null);
  const collectionsMenuEnabled = route.page !== "collections";

  const cancelCollectionsMenuOpen = () => {
    if (collectionsMenuOpenTimerRef.current !== null) {
      window.clearTimeout(collectionsMenuOpenTimerRef.current);
      collectionsMenuOpenTimerRef.current = null;
    }
  };

  const cancelCollectionsMenuClose = () => {
    if (collectionsMenuCloseTimerRef.current !== null) {
      window.clearTimeout(collectionsMenuCloseTimerRef.current);
      collectionsMenuCloseTimerRef.current = null;
    }
  };

  const openCollectionsMenu = () => {
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    setCollectionsMenuOpen(true);
  };

  const scheduleCollectionsMenuOpen = () => {
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    collectionsMenuOpenTimerRef.current = window.setTimeout(() => {
      setCollectionsMenuOpen(true);
      collectionsMenuOpenTimerRef.current = null;
    }, 180);
  };

  const scheduleCollectionsMenuClose = () => {
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    collectionsMenuCloseTimerRef.current = window.setTimeout(() => {
      setCollectionsMenuOpen(false);
      collectionsMenuCloseTimerRef.current = null;
    }, 140);
  };

  useEffect(() => {
    setCollectionsMenuOpen(false);
    cancelCollectionsMenuOpen();
    cancelCollectionsMenuClose();
    return () => {
      cancelCollectionsMenuOpen();
      cancelCollectionsMenuClose();
    };
  }, [route.page, route.id]);

  const scrollCurrentRouteToTop = (event, targetRoute) => {
    const isSameRoute = route.page === targetRoute.page
      && route.id === targetRoute.id
      && route.anchor === targetRoute.anchor;
    if (!isSameRoute) return;

    event.preventDefault();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shouldAnimateReturn = window.scrollY > 2 && !reducedMotion;
    positionRoute(targetRoute, shouldAnimateReturn ? "smooth" : "auto");
  };

  return (
    <>
      <header className="archive-nav">
      <a
        className="archive-nav__brand"
        href="#top"
        onClick={(event) => scrollCurrentRouteToTop(event, { page: "home", anchor: "top" })}
      >
        {archiveName}
      </a>
      <nav aria-label={language === "zh" ? "作品导航" : "作品ナビゲーション"}>
        <a
          className={route.page === "home" && route.anchor === "top" ? "is-current" : ""}
          href="#top"
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "home", anchor: "top" })}
        >
          <span>{language === "zh" ? "主页" : "ホーム"}</span><small>HOME</small>
        </a>
        <a
          className={route.page === "collections" ? "is-current" : ""}
          href="#/collections"
          aria-haspopup={collectionsMenuEnabled ? "true" : undefined}
          aria-expanded={collectionsMenuEnabled ? collectionsMenuOpen : undefined}
          onMouseEnter={collectionsMenuEnabled ? scheduleCollectionsMenuOpen : undefined}
          onMouseLeave={collectionsMenuEnabled ? scheduleCollectionsMenuClose : undefined}
          onFocus={collectionsMenuEnabled ? openCollectionsMenu : undefined}
          onBlur={collectionsMenuEnabled ? scheduleCollectionsMenuClose : undefined}
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "collections" })}
        >
          <span>{language === "zh" ? "作品集" : "作品集"}</span><small>COLLECTIONS</small>
        </a>
        <a
          className={route.page === "archive" ? "is-current" : ""}
          href="#/archive"
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "archive" })}
        >
          <span>{language === "zh" ? "全部照片" : "全写真"}</span><small>ARCHIVE</small>
        </a>
        <a
          className={route.page === "about" ? "is-current" : ""}
          href="#/about"
          onClick={(event) => scrollCurrentRouteToTop(event, { page: "about" })}
        >
          <span>{language === "zh" ? "关于" : "紹介"}</span><small>ABOUT</small>
        </a>
      </nav>

      </header>

      {collectionsMenuEnabled && <div
        className={`archive-nav__collections-panel${collectionsMenuOpen ? " is-open" : ""}`}
        aria-hidden={!collectionsMenuOpen}
        onMouseEnter={openCollectionsMenu}
        onMouseLeave={scheduleCollectionsMenuClose}
        onFocus={openCollectionsMenu}
        onBlur={scheduleCollectionsMenuClose}
      >
        <div className="archive-nav__collections-panel-heading">
          <span>{language === "zh" ? "画集入口" : "作品集入口"}</span>
          <small>COLLECTION INDEX</small>
        </div>
        <div className="archive-nav__collections-list">
          {collections.map((collection, index) => {
            const cover = photoMap.get(collection.coverPhotoId);
            const title = localizedField(collection, "title", language).replace(/\s*\n\s*/g, " ");
            const currentCollectionId = route.page === "collection"
              ? normalizeCollectionRouteId(route.id)
              : "";
            const isCurrentCollection = Boolean(currentCollectionId)
              && currentCollectionId === normalizeCollectionRouteId(collection.id);
            return (
              <a
                className={`archive-nav__collection-entry${isCurrentCollection ? " is-current" : ""}`}
                aria-current={isCurrentCollection ? "page" : undefined}
                href={collectionHref(collection)}
                key={collection.id}
                tabIndex={collectionsMenuOpen ? 0 : -1}
                onClick={() => setCollectionsMenuOpen(false)}
              >
                <span className="archive-nav__collection-thumb" aria-hidden="true">
                  {cover && <DeferredImage src={cover.thumbSrc || cover.src} alt="" loading="lazy" />}
                </span>
                <span className="archive-nav__collection-copy">
                  <b lang={language === "zh" ? "zh-CN" : "ja"}>{title}</b>
                  <small>{collection.titleEn || collection.focus || "PHOTOGRAPHIC COLLECTION"}</small>
                </span>
                <span className="archive-nav__collection-state">
                  <span className="archive-nav__collection-number">{String(index + 1).padStart(2, "0")}</span>
                </span>
              </a>
            );
          })}
        </div>
        <a
          className="archive-nav__collections-all"
          href="#/collections"
          tabIndex={collectionsMenuOpen ? 0 : -1}
          onClick={(event) => {
            setCollectionsMenuOpen(false);
            scrollCurrentRouteToTop(event, { page: "collections" });
          }}
        >
          <span>{language === "zh" ? "查看全部作品集" : "すべての作品集を見る"}</span>
          <ArrowRight size={15} weight="thin" />
        </a>
      </div>}
    </>
  );
}



export function HomeHero({ content, collection, heroWork, workCount, onOpen, language, publicNumber }) {
  const displayTitle = publicPhotoTitle(heroWork, language, publicNumber);
  const displayEnglish = publicPhotoEnglishTitle(heroWork);

  return (
    <section className={`hero hero--${resolveHeroCoverPreset(content.site.heroCoverPreset)}`} id="top" aria-labelledby="hero-title">
      <div className="hero__copy reveal">
        <p className="hero__eyebrow" lang={language === "zh" ? "zh-CN" : "ja"}>
          {language === "zh" ? content.site.heroEyebrowZh || content.site.heroEyebrow : content.site.heroEyebrow}
        </p>
        <h1 id="hero-title" lang={language === "zh" ? "zh-CN" : "ja"}>{localizedField(content.site, "heroTitle", language)}</h1>
        <p className="hero__title-en">{content.site.heroTitleEn}</p>
        <a className="hero__action" href="#collections" onClick={(event) => smoothScrollToSection(event, "collections")}>
          <span>
            <b lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.heroActionZh || content.site.heroAction : content.site.heroAction}</b>
            <small>{content.site.heroActionEn}</small>
          </span>
          <ArrowDownRight size={22} weight="thin" />
        </a>
      </div>

      <div className="hero__image cover-drafting-frame reveal">
        <CoverDraftingCorners />
        <button
          type="button"
          className="cover-drafting-frame__media"
          onClick={() => onOpen(heroWork.id)}
          aria-label={`全屏查看作品 ${publicNumber}：${displayTitle}`}
        >
          <DeferredImage src={heroWork.src} alt={heroWork.alt || displayTitle} fetchPriority="high" />
        </button>
      </div>

      <div className="hero__caption reveal">
        <span>FRAME {publicNumber}</span>
        <span>{displayTitle}{displayEnglish ? ` / ${displayEnglish}` : ""}</span>
        <time dateTime={asDateTime(heroWork.date)}>{heroWork.date}</time>
      </div>

      <dl className="hero__facts reveal">
        <div><dt>ARCHIVE</dt><dd>{localizedField(collection, "statusLabel", language)}</dd></div>
        <div><dt>UPDATED</dt><dd>{heroWork.date || "—"}</dd></div>
        <div><dt>WORKS</dt><dd>{String(workCount).padStart(2, "0")} PHOTOGRAPHS</dd></div>
      </dl>
    </section>
  );
}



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



export function CollectionsPage({ collections, photoMap, language, publicNumberMap }) {
  return (
    <main className="collections-page" aria-label={language === "zh" ? "作品集" : "作品集"}>
      <CollectionOverview
        collections={collections}
        photoMap={photoMap}
        language={language}
        publicNumberMap={publicNumberMap}
      />
    </main>
  );
}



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



export function HomeAbout({ content, language }) {
  return (
    <section className="about-preview" aria-labelledby="about-preview-title">
      <p className="section-label">{localizedAboutLabel(content.site, language)}</p>
      <div className="about-preview__copy reveal">
        <p className="about-preview__lead" lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutLeadZh || content.site.aboutLead : content.site.aboutLead}</p>
        <div>
          <h2 id="about-preview-title">{content.site.aboutName}</h2>
          <p lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutZh || content.site.aboutJa : content.site.aboutJa}</p>
          <a className="text-link" href="#/about"><span>{language === "zh" ? "了解更多" : "紹介を見る"}</span><ArrowDownRight size={18} weight="thin" /></a>
        </div>
      </div>
    </section>
  );
}



function ExhibitNote({ exhibit, language }) {
  const MarkIcon = spaceMarkIcons[exhibit.mark] || Square;
  const localNote = language === "zh" ? exhibit.noteZh || exhibit.noteJa : exhibit.noteJa || exhibit.noteZh;
  if (!localNote && !exhibit.noteEn) return null;
  return (
    <div className={`exhibit__note exhibit__note--${exhibit.mark || "square"}`}>
      <MarkIcon size={18} weight="thin" />
      <div>
        {localNote && <span lang={language === "zh" ? "zh-CN" : "ja"}>{localNote}</span>}
        {exhibit.noteEn && <span>{exhibit.noteEn}</span>}
      </div>
    </div>
  );
}



function WorkCard({ work, position, onOpen, onSocialOpen, language, cardId, publicNumber, priority = false, compact = false, className = "", maxHeightVh = 62 }) {
  if (!work) return null;
  const displayTitle = publicPhotoTitle(work, language, publicNumber);
  const displayEnglish = publicPhotoEnglishTitle(work);
  const intrinsicSize = photoIntrinsicSize(work);
  return (
    <article
      className={`work-card work-card--${work.shape || "portrait"} work-card--${position}${compact ? " work-card--compact" : ""}${className ? ` ${className}` : ""}`}
      data-photo-id={work.id}
      aria-labelledby={`work-${cardId}`}
      style={{ "--work-card-max-width": `${Math.max(1, (intrinsicSize.width / intrinsicSize.height) * maxHeightVh)}vh` }}
    >
      <button type="button" className="work-card__image reveal" onClick={() => onOpen(work.id)} aria-label={`全屏查看作品 ${publicNumber}：${displayTitle}`}>
        <DeferredImage
          src={work.src}
          alt={work.alt || `${displayTitle}，${work.date}`}
          loading={priority ? "eager" : "lazy"}
          width={intrinsicSize.width}
          height={intrinsicSize.height}
        />
      </button>
      <div className="work-card__meta reveal">
        <span>{publicNumber}</span>
        <div>
          <h4 id={`work-${cardId}`} lang={language === "zh" ? "zh-CN" : "ja"}>{displayTitle}</h4>
          {displayEnglish && <p>{displayEnglish}</p>}
        </div>
        {compact ? (
          <time dateTime={asDateTime(work.date)}>{work.date}</time>
        ) : (
          <div className="work-card__date-social">
            <time dateTime={asDateTime(work.date)}>{work.date}</time>
            <PhotoSocialQuickActions photoId={work.id} language={language} onOpenComments={onSocialOpen} />
          </div>
        )}
        {!compact && <PhotoDisplayDetails photo={work} language={language} />}
      </div>
    </article>
  );
}



function RelatedPhotoGroup({ group, groupIndex, photoMap, exhibit, onOpen, onSocialOpen, language, publicNumberMap, cardPrefix, priority = false, className = "", maxHeightVh = 62 }) {
  const layout = resolveRelatedGroupLayout(group);
  const positions = new Map((exhibit.works || []).map((photoId, index) => [photoId, index]));
  const photos = (group.photoIds || [])
    .filter((photoId) => photoMap.has(photoId))
    .sort((left, right) => (positions.get(left) ?? Number.MAX_SAFE_INTEGER) - (positions.get(right) ?? Number.MAX_SAFE_INTEGER));
  if (photos.length < 2) return null;

  return (
    <aside className={`related-photo-group related-photo-group--${layout}${className ? ` ${className}` : ""}`} aria-label={language === "zh" ? `关联影像组 ${groupIndex + 1}` : `関連写真セット ${groupIndex + 1}`}>
      <div className="related-photo-group__grid">
        {photos.map((photoId, index) => (
          <WorkCard
            work={photoMap.get(photoId)}
            position={index + 1}
            onOpen={onOpen}
            onSocialOpen={onSocialOpen}
            language={language}
            publicNumber={publicNumberMap.get(photoId) || String((positions.get(photoId) ?? index) + 1).padStart(2, "0")}
            cardId={`${cardPrefix}-${group.id}-${photoId}-${index}`}
            priority={priority && index < 2}
            compact
            maxHeightVh={maxHeightVh}
            key={`${group.id}-${photoId}`}
          />
        ))}
      </div>
    </aside>
  );
}



export function CollectionPage({ collection, collectionIndex, collectionCount, photoMap, onOpen, onSocialOpen, language, publicNumberMap }) {
  const workMaxHeightVh = collection.density === "air" ? 58 : collection.density === "record" ? 66 : 62;
  const cover = photoMap.get(collection.coverPhotoId) || photoMap.get(collection.photoIds[0]);
  const coverPublicNumber = cover ? publicNumberMap.get(cover.id) || "—" : "—";
  const coverDisplayTitle = cover ? publicPhotoTitle(cover, language, coverPublicNumber) : "";
  const titleLines = localizedField(collection, "title", language).split("\n");
  const introLines = localizedField(collection, "intro", language).split("\n");
  const categoryId = `category-${collection.id}`;
  const [activeExhibitId, setActiveExhibitId] = useState(collection.exhibits[0]?.id || "");
  const chapterScrollLockRef = useRef(null);
  const chapterScrollFrameRef = useRef(null);
  const chapterScrollFallbackRef = useRef(null);
  const chapterNavListRef = useRef(null);
  const collectionStoryRef = useRef(null);

  useEffect(() => {
    chapterScrollLockRef.current = null;
    setActiveExhibitId(collection.exhibits[0]?.id || "");
  }, [collection.id, collection.exhibits]);

  const chapterAnchorId = (exhibitId) => `exhibit-anchor-${collection.id}-${exhibitId}`;
  const chapterOffset = () => window.innerWidth <= 640 ? 112 : 96;

  const alignChapterAnchor = (exhibitId, behavior = "auto") => {
    const target = document.getElementById(chapterAnchorId(exhibitId));
    if (!target) return false;
    target.scrollIntoView({ block: "start", inline: "nearest", behavior });
    return true;
  };

  useEffect(() => {
    if (collection.exhibits.length < 2) return undefined;

    const getAnchors = () => collection.exhibits
      .map((exhibit) => document.getElementById(chapterAnchorId(exhibit.id)))
      .filter(Boolean);

    const syncActiveExhibit = () => {
      const anchors = getAnchors();
      if (!anchors.length) return;

      const activationLine = chapterOffset() + 12;
      let activeAnchor = anchors[0];

      for (const anchor of anchors) {
        if (anchor.getBoundingClientRect().top <= activationLine) activeAnchor = anchor;
        else break;
      }

      const nextId = activeAnchor.dataset.exhibitId;
      if (nextId) setActiveExhibitId((current) => current === nextId ? current : nextId);
    };

    const handleViewportChange = () => {
      if (chapterScrollFrameRef.current !== null) return;
      chapterScrollFrameRef.current = window.requestAnimationFrame(() => {
        chapterScrollFrameRef.current = null;
        if (!chapterScrollLockRef.current) syncActiveExhibit();
      });
    };

    const finishManualScroll = () => {
      const lockedId = chapterScrollLockRef.current;
      if (!lockedId) return;
      setActiveExhibitId(lockedId);
      chapterScrollLockRef.current = null;
      if (chapterScrollFallbackRef.current !== null) {
        window.clearTimeout(chapterScrollFallbackRef.current);
        chapterScrollFallbackRef.current = null;
      }
      syncActiveExhibit();
    };

    syncActiveExhibit();
    window.addEventListener("scroll", handleViewportChange, { passive: true });
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scrollend", finishManualScroll);

    return () => {
      window.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scrollend", finishManualScroll);
      if (chapterScrollFrameRef.current !== null) window.cancelAnimationFrame(chapterScrollFrameRef.current);
      if (chapterScrollFallbackRef.current !== null) window.clearTimeout(chapterScrollFallbackRef.current);
    };
  }, [collection.id, collection.exhibits]);

  const scrollToExhibit = (exhibitId) => {
    if (!document.getElementById(chapterAnchorId(exhibitId))) return;

    if (chapterScrollFallbackRef.current !== null) window.clearTimeout(chapterScrollFallbackRef.current);
    chapterScrollLockRef.current = exhibitId;
    setActiveExhibitId(exhibitId);

    window.requestAnimationFrame(() => alignChapterAnchor(exhibitId, "smooth"));

    // Older browsers do not expose scrollend. This only releases the active
    // index lock; it never performs a second position correction.
    chapterScrollFallbackRef.current = window.setTimeout(() => {
      if (chapterScrollLockRef.current === exhibitId) chapterScrollLockRef.current = null;
      chapterScrollFallbackRef.current = null;
    }, 1200);
  };

  useLayoutEffect(() => {
    if (!activeExhibitId || window.innerWidth > 640) return;

    const list = chapterNavListRef.current;
    const activeButton = Array.from(list?.querySelectorAll("[data-exhibit-nav-id]") || [])
      .find((button) => button.dataset.exhibitNavId === activeExhibitId);
    if (!list || !activeButton) return;

    const listRect = list.getBoundingClientRect();
    const buttonRect = activeButton.getBoundingClientRect();
    // Apply the correction before paint. Waiting for a normal effect or a
    // requestAnimationFrame lets the browser briefly expose its own scroll
    // anchoring/snap adjustment, which looks like the active item nudging
    // right and then returning.
    const preferredAnchor = listRect.width * 0.36;
    const buttonAnchor = (buttonRect.left - listRect.left) + (buttonRect.width / 2);
    const targetLeft = list.scrollLeft + buttonAnchor - preferredAnchor;
    const maximumLeft = Math.max(0, list.scrollWidth - list.clientWidth);
    const nextLeft = Math.min(maximumLeft, Math.max(0, targetLeft));
    if (Math.abs(nextLeft - list.scrollLeft) < 1) return;

    list.scrollLeft = nextLeft;
  }, [activeExhibitId, collection.id]);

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
        {collection.exhibits.length > 1 && (
          <nav className="chapter-nav" aria-label={language === "zh" ? "子分类导航" : "小分類ナビゲーション"}>
            <span>{language === "zh" ? "章节" : "章"}</span>
            <ol ref={chapterNavListRef}>
              {collection.exhibits.map((exhibit, index) => (
                <li key={exhibit.id}>
                  <button
                    type="button"
                    aria-current={activeExhibitId === exhibit.id ? "true" : undefined}
                    data-exhibit-nav-id={exhibit.id}
                    onClick={() => scrollToExhibit(exhibit.id)}
                  >
                    <small>{String(index + 1).padStart(2, "0")}</small>
                    <b lang={language === "zh" ? "zh-CN" : "ja"}>{localizedName(exhibit, language)}</b>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className="collection-story" ref={collectionStoryRef}>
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
                  id={chapterAnchorId(exhibit.id)}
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



export function ArchivePage({ collections, works, onOpen, language, publicNumberMap }) {
  const [filterId, setFilterId] = useState("all");
  const [sortMode, setSortMode] = useState("newest");
  const [gridDensity, setGridDensity] = useState("compact");
  const visibleIds = useMemo(() => {
    if (filterId === "all") return null;
    return new Set(collections.find((collection) => collection.id === filterId)?.photoIds || []);
  }, [collections, filterId]);
  const filteredWorks = useMemo(() => {
    const filtered = visibleIds ? works.filter((work) => visibleIds.has(work.id)) : works;
    return [...filtered].sort((left, right) => {
      if (sortMode === "oldest") return photoTimestamp(left) - photoTimestamp(right);
      if (sortMode === "number") return Number(publicNumberMap.get(left.id) || 0) - Number(publicNumberMap.get(right.id) || 0);
      if (sortMode === "title") return localizedName(left, language).localeCompare(localizedName(right, language), language === "zh" ? "zh-CN" : "ja");
      return photoTimestamp(right) - photoTimestamp(left);
    });
  }, [language, publicNumberMap, sortMode, visibleIds, works]);

  useEffect(() => {
    if (filterId !== "all" && !collections.some((collection) => collection.id === filterId)) setFilterId("all");
  }, [collections, filterId]);


  return (
    <main className="archive-page">
      <header className="section-intro archive-page__intro reveal">
        <p className="section-label">ARCHIVE / {language === "zh" ? "全部照片" : "全写真"}</p>
        <div>
          <h1 lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? "影像索引" : "写真索引"}</h1>
          <span>COMPLETE PHOTOGRAPHIC INDEX</span>
        </div>
        <p>{language === "zh" ? "用于快速查找的完整照片网格。点击任意照片即可查看标题与完整拍摄参数。" : "すべての写真を素早く探すための一覧。写真を開くとタイトルと撮影情報を確認できる。"}</p>
      </header>

      <div className="archive-filter archive-index-bar reveal" role="group" aria-label={language === "zh" ? "照片分类筛选" : "写真分類フィルター"}>
        <button type="button" aria-pressed={filterId === "all"} onClick={() => setFilterId("all")}>{language === "zh" ? "全部" : "すべて"}<small>{works.length}</small></button>
        {collections.map((collection) => (
          <button type="button" aria-pressed={filterId === collection.id} onClick={() => setFilterId(collection.id)} key={collection.id}>
            {localizedField(collection, "title", language).replace(/\n/g, " ")}<small>{collection.photoIds.length}</small>
          </button>
        ))}
      </div>

      <div className="archive-controls archive-index-bar reveal" aria-label={language === "zh" ? "照片排列设置" : "写真の並び設定"}>
        <span>{language === "zh" ? `${filteredWorks.length} 张照片` : `${filteredWorks.length} 枚`}</span>
        <label>
          <span>{language === "zh" ? "排序" : "並び順"}</span>
          <select value={sortMode} onChange={(event) => setSortMode(event.target.value)}>
            <option value="newest">{language === "zh" ? "拍摄时间 · 新到旧" : "撮影日 · 新しい順"}</option>
            <option value="oldest">{language === "zh" ? "拍摄时间 · 旧到新" : "撮影日 · 古い順"}</option>
            <option value="number">{language === "zh" ? "公开序号" : "公開番号"}</option>
            <option value="title">{language === "zh" ? "标题" : "タイトル"}</option>
          </select>
        </label>
        <div className="archive-density" role="group" aria-label={language === "zh" ? "照片大小" : "写真サイズ"}>
          <button type="button" aria-pressed={gridDensity === "large"} onClick={() => setGridDensity("large")}>{language === "zh" ? "大图" : "大"}</button>
          <button type="button" aria-pressed={gridDensity === "compact"} onClick={() => setGridDensity("compact")}>{language === "zh" ? "小图" : "小"}</button>
          <button type="button" aria-pressed={gridDensity === "dense"} onClick={() => setGridDensity("dense")}>{language === "zh" ? "密集" : "密"}</button>
        </div>
      </div>

      <div className={`archive-grid is-${gridDensity}`} key={`${filterId}-${sortMode}-${gridDensity}`}>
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
            <button type="button" onClick={() => onOpen(work.id)} aria-label={`全屏查看作品 ${publicNumber}：${displayTitle}`}>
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
      </div>
    </main>
  );
}



export function AboutPage({ content, language }) {
  const avatarSrc = String(content.site.aboutAvatarSrc || "").trim();
  const avatarAlt = String(content.site.aboutAvatarAlt || content.site.aboutName || "").trim();
  const contactEmail = String(content.site.contactEmail || "2228055359@qq.com").trim();

  return (
    <main className="about-page" id="about" aria-labelledby="about-title">
      <div className="about-page__heading reveal">
        <p className="section-label">{localizedAboutLabel(content.site, language)}</p>
        <p className="about-page__lead" lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutLeadZh || content.site.aboutLead : content.site.aboutLead}</p>
      </div>
      <div className="about-page__body reveal">
        <p>PHOTOGRAPHER / ARCHIVE KEEPER</p>
        <section className={`about-page__identity${avatarSrc ? " has-avatar" : ""}`}>
          {avatarSrc && (
            <figure className="about-page__portrait">
              <span className="about-page__portrait-frame" aria-hidden="true" />
              <span className="about-page__portrait-corner" aria-hidden="true" />
              <DeferredImage src={avatarSrc} alt={avatarAlt} decoding="async" showPlaceholder={false} />
            </figure>
          )}
          <h1 id="about-title">{content.site.aboutName}</h1>
        </section>
        <div className="about-page__copy">
          <p lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutZh || content.site.aboutJa : content.site.aboutJa}</p>
          <p>{content.site.aboutEn}</p>
        </div>
        {contactEmail && (
          <a className="about-page__contact" href={`mailto:${contactEmail}`}>
            <span>{language === "zh" ? "联系邮箱" : "連絡先"}</span>
            <b>{contactEmail}</b>
          </a>
        )}
        <a className="text-link" href="#/collections"><ArrowLeft size={17} weight="thin" /><span>{language === "zh" ? "返回作品集" : "作品集へ戻る"}</span></a>
      </div>
    </main>
  );
}
