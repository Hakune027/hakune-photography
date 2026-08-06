import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowDownRight, ArrowLeft, ArrowRight, ChatCircle, Circle, Heart, Moon, PaperPlaneRight, Square, StarFour, SunDim, X } from "@phosphor-icons/react";
import portfolioContent from "../content/site.json";
import { resolveExhibitLayout, resolveRelatedGroupLayout } from "./exhibit-layout";
import { createPublicPhotoNumberMap, publicPhotoIds } from "./content-model";
import { createRevealController, notifyContentMotionReleased } from "./motion-controller";
import { setDocumentFavicon } from "./site-assets";
import { deleteOwnPhotoComment, getPhotoComments, getPhotoSocial, setPhotoLiked, submitPhotoComment, TURNSTILE_SITE_KEY } from "./social-api";
import { TurnstileWidget } from "./TurnstileWidget";

const spaceMarkIcons = {
  circle: Circle,
  square: Square,
  star: StarFour,
};

const heroCoverPresetIds = new Set(["editorial", "reverse", "centered", "immersive", "poster"]);

function resolveHeroCoverPreset(value) {
  return heroCoverPresetIds.has(value) ? value : "editorial";
}

function findActiveCollection(content, collections = content.collections) {
  return collections.find((collection) => collection.id === content.site.defaultCollectionId) || collections[0];
}

function asDateTime(date = "") {
  const [day, month, year] = date.split(".");
  return year && month && day ? `${year}-${month}-${day}` : undefined;
}

function photoTimestamp(photo) {
  const date = asDateTime(photo?.date);
  return date ? Date.parse(`${date}T00:00:00`) : 0;
}

function latestPhotoDate(collection, photoMap) {
  return collection.photoIds
    .map((id) => photoMap.get(id)?.date)
    .filter(Boolean)
    .sort((left, right) => (asDateTime(right) || "").localeCompare(asDateTime(left) || ""))[0] || "—";
}

function localizedName(item, language) {
  return language === "zh" ? item?.zh || item?.ja || "" : item?.ja || item?.zh || "";
}

function publicPhotoFileStems(photo) {
  return [photo?.src, photo?.thumbSrc]
    .map((value) => String(value || "").split(/[?#]/)[0].split("/").pop() || "")
    .map((value) => {
      try { return decodeURIComponent(value); } catch { return value; }
    })
    .map((value) => value.replace(/\.[a-z0-9]+$/i, "").trim().toLocaleLowerCase())
    .filter(Boolean);
}

function looksLikeUnnamedPhotoTitle(value, photo) {
  const stem = String(value || "")
    .trim()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase();
  if (!stem) return true;

  if (publicPhotoFileStems(photo).includes(stem)) return true;
  if (stem === String(photo?.id || "").trim().toLocaleLowerCase()) return true;

  const deviceFileName = /^(?:img|dsc|dscf|dscn|pxl|mvimg|photo|image|frame|screenshot|screen[\s_-]*shot|wechat|wx[_-]*camera|mmexport|pic|snap)[\s._-]*[a-z0-9][a-z0-9\s._-]*$/i;
  const timestampOnly = /^(?:19|20)\d{6}(?:[\s._-]*\d{4,6})?(?:[\s._-]*\d+)?$/;
  const genericName = /^(?:untitled|unnamed|未命名|无标题|無題|照片|写真|图片|圖像)(?:[\s._-]*\d+)?$/i;

  return deviceFileName.test(stem) || timestampOnly.test(stem) || genericName.test(stem);
}

function isPubliclyUnnamedPhoto(photo) {
  const titles = [photo?.ja, photo?.zh, photo?.en]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  if (!titles.length) return true;
  return titles.every((value) => looksLikeUnnamedPhotoTitle(value, photo));
}

function publicPhotoTitle(photo, language, publicNumber) {
  if (!isPubliclyUnnamedPhoto(photo)) return localizedName(photo, language);
  return publicNumber;
}

function publicPhotoEnglishTitle(photo) {
  const english = String(photo?.en || "").trim();
  if (!isPubliclyUnnamedPhoto(photo) && english && !looksLikeUnnamedPhotoTitle(english, photo)) return english;
  return "";
}

function localizedField(item, base, language) {
  if (!item) return "";
  return language === "zh"
    ? item[`${base}Zh`] || item[`${base}Ja`] || item[base] || ""
    : item[`${base}Ja`] || item[base] || item[`${base}Zh`] || "";
}

function localizedPhotoDescription(photo, language) {
  if (!photo) return "";
  return language === "zh"
    ? photo.descriptionZh || photo.descriptionJa || photo.descriptionEn || ""
    : photo.descriptionJa || photo.descriptionZh || photo.descriptionEn || "";
}

function localizedAboutLabel(site, language) {
  if (language !== "zh") return "ABOUT / 紹介";

  const raw = String(site?.aboutLabelZh || site?.aboutLabel || "").trim();
  if (!raw) return "ABOUT / 关于";
  if (raw.includes("/") && /关于/.test(raw) && /ABOUT/i.test(raw)) return raw;
  if (/^ABOUT$/i.test(raw)) return "ABOUT / 关于";
  if (raw === "关于") return "ABOUT / 关于";
  if (/ABOUT/i.test(raw) && !/关于/.test(raw)) return `${raw} / 关于`;
  if (/关于/.test(raw) && !/ABOUT/i.test(raw)) return `ABOUT / ${raw}`;
  return raw;
}

function numericCoordinate(value, minimum, maximum) {
  if (value === "" || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) return null;
  return number;
}

function photoLocation(photo, language) {
  if (!photo) return null;
  const latitude = numericCoordinate(photo.latitude ?? photo.gpsLatitude, -90, 90);
  const longitude = numericCoordinate(photo.longitude ?? photo.gpsLongitude, -180, 180);
  if (latitude === null || longitude === null) return null;
  if (latitude === 0 && longitude === 0) return null;

  const label = language === "zh"
    ? photo.locationZh || photo.locationJa || photo.location || ""
    : photo.locationJa || photo.locationZh || photo.location || "";
  const coordinateLabel = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  return { latitude, longitude, label: String(label || "").trim(), coordinateLabel };
}

function photoDescriptionLayout(description) {
  const normalized = String(description || "").trim();
  if (!normalized) return "none";

  const visibleCharacters = Array.from(normalized.replace(/\s+/g, "")).length;
  const explicitLines = normalized.split(/\r?\n/).filter((line) => line.trim()).length;
  const weightedLength = visibleCharacters + Math.max(0, explicitLines - 1) * 12;

  if (weightedLength <= 28) return "short";
  if (weightedLength <= 74) return "medium";
  return "long";
}

function photoParameterItems(photo) {
  if (!photo) return [];
  return [
    ["FOCAL", photo.focal35],
    ["APERTURE", photo.aperture],
    ["SHUTTER", photo.shutter],
    ["ISO", photo.iso],
  ].filter(([, value]) => Boolean(value));
}

function normalizeThemeMode(value, fallback = "light") {
  return value === "dark" || value === "light" ? value : fallback;
}

function siteShareDescription(site = {}) {
  const customDescription = String(site.shareDescription || "").trim();
  if (customDescription) return customDescription;
  const archiveName = String(site.archiveName || "HAKUNE ARCHIVE").trim();
  return `${archiveName}：记录光、城市与日常之间的摄影作品集。`;
}

function setDocumentMeta(selector, attributes, content) {
  let element = document.head.querySelector(selector);
  if (!element) {
    element = document.createElement("meta");
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

function resolveThemeTokens(theme = {}, mode = "light") {
  const light = {
    paper: theme.paper || "#f7f5f0",
    ink: theme.ink || "#252421",
    muted: theme.muted || "#77736d",
    accent: theme.accent || "#bb2d24",
    ambientOpacity: typeof theme.ambientOpacity === "number" ? theme.ambientOpacity : 0.5,
    motionSeconds: theme.motionSeconds || 60,
  };

  if (mode !== "dark") return light;

  return {
    paper: theme.darkPaper || "#121416",
    ink: theme.darkInk || "#ede7dd",
    muted: theme.darkMuted || "#a7a095",
    accent: theme.darkAccent || light.accent,
    ambientOpacity: typeof theme.darkAmbientOpacity === "number" ? theme.darkAmbientOpacity : Math.min(0.88, light.ambientOpacity + 0.08),
    motionSeconds: light.motionSeconds,
  };
}

function PhotoDisplayDetails({ photo, language, compact = false }) {
  const parameters = photoParameterItems(photo);
  const description = localizedPhotoDescription(photo, language).trim();
  const descriptionLayout = photoDescriptionLayout(description);
  if (!parameters.length && !description) return null;

  return (
    <div className={`photo-display-details${compact ? " photo-display-details--compact" : ""}${description ? ` photo-display-details--description-${descriptionLayout}` : ""}`}>
      {parameters.length > 0 && (
        <dl className="photo-display-details__parameters">
          {parameters.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
      {description && <p className="photo-display-details__description" lang={language === "zh" ? "zh-CN" : "ja"}>{description}</p>}
    </div>
  );
}

function routeFromHashValue(hashValue = "") {
  let raw = "";
  try {
    raw = decodeURIComponent(String(hashValue).replace(/^#/, ""));
  } catch {
    raw = String(hashValue).replace(/^#/, "");
  }
  if (!raw || raw === "top") return { page: "home", anchor: "top" };
  if (["collections", "recent"].includes(raw)) return { page: "home", anchor: raw };
  if (raw === "/collections") return { page: "collections" };
  if (raw === "/archive") return { page: "archive" };
  if (raw === "/about") return { page: "about" };
  if (raw.startsWith("/collection/")) return { page: "collection", id: raw.slice("/collection/".length) };
  return { page: "home", anchor: "top" };
}

function routeFromHash() {
  return routeFromHashValue(window.location.hash);
}

function normalizeCollectionRouteId(value) {
  if (value === undefined || value === null) return "";
  try {
    return decodeURIComponent(String(value)).trim().replace(/\/+$/, "");
  } catch {
    return String(value).trim().replace(/\/+$/, "");
  }
}

function collectionHref(collection) {
  return `#/collection/${encodeURIComponent(collection.id)}`;
}

function isSameRenderedRoute(currentRoute, nextRoute) {
  return currentRoute.page === nextRoute.page
    && normalizeCollectionRouteId(currentRoute.id) === normalizeCollectionRouteId(nextRoute.id);
}

function pageTransitionDirection(currentRoute, nextRoute) {
  if (["home", "collections"].includes(currentRoute.page) && nextRoute.page === "collection") return "forward";
  if (currentRoute.page === "collection" && ["home", "collections"].includes(nextRoute.page)) return "back";
  if (currentRoute.page === "home" && nextRoute.page !== "home") return "forward";
  if (currentRoute.page !== "home" && nextRoute.page === "home") return "back";
  return "neutral";
}

let routePositionFrame = null;
let routePositionPreviousBehavior = null;

function positionRoute(route, behavior = "auto") {
  const root = document.documentElement;
  const body = document.body;

  if (routePositionFrame !== null) {
    window.cancelAnimationFrame(routePositionFrame);
    routePositionFrame = null;
  }

  if (behavior !== "auto") {
    if (route.page === "home" && route.anchor) {
      const target = document.getElementById(route.anchor);
      if (target) {
        target.scrollIntoView({ block: "start", inline: "nearest", behavior });
        return;
      }
    }

    window.scrollTo({ top: 0, left: 0, behavior });
    return;
  }

  if (routePositionPreviousBehavior === null) routePositionPreviousBehavior = root.style.scrollBehavior;
  root.style.scrollBehavior = "auto";

  const applyPosition = () => {
    if (route.page === "home" && route.anchor) {
      const target = document.getElementById(route.anchor);
      if (target) {
        target.scrollIntoView({ block: "start", inline: "nearest", behavior: "auto" });
        return;
      }
    }

    root.scrollTop = 0;
    body.scrollTop = 0;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  };

  applyPosition();
  routePositionFrame = window.requestAnimationFrame(() => {
    applyPosition();
    routePositionFrame = window.requestAnimationFrame(() => {
      applyPosition();
      root.style.scrollBehavior = routePositionPreviousBehavior || "";
      routePositionPreviousBehavior = null;
      routePositionFrame = null;
    });
  });
}


function smoothScrollToSection(event, targetId) {
  event.preventDefault();
  const target = document.getElementById(targetId);
  if (!target) return;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({
    block: "start",
    inline: "nearest",
    behavior: reducedMotion ? "auto" : "smooth",
  });
}

function LanguageSwitcher({ language, onChange }) {
  return (
    <div className="language-switcher" role="group" aria-label="显示语言">
      <span>LANGUAGE</span>
      <button type="button" aria-pressed={language === "zh"} onClick={() => onChange("zh")}>中文</button>
      <i>/</i>
      <button type="button" aria-pressed={language === "ja"} onClick={() => onChange("ja")}>日本語</button>
    </div>
  );
}

function ThemeModeSwitcher({ mode, onChange, language }) {
  const isDark = mode === "dark";
  const label = language === "zh" ? "显示模式" : "表示モード";
  return (
    <div className="theme-switcher" role="group" aria-label={label}>
      <span>THEME</span>
      <button type="button" aria-pressed={!isDark} onClick={() => onChange("light")}>
        <SunDim size={13} weight={!isDark ? "fill" : "regular"} />
        <em>{language === "zh" ? "浅色" : "ライト"}</em>
      </button>
      <i>/</i>
      <button type="button" aria-pressed={isDark} onClick={() => onChange("dark")}>
        <Moon size={13} weight={isDark ? "fill" : "regular"} />
        <em>{language === "zh" ? "暗色" : "ダーク"}</em>
      </button>
    </div>
  );
}

function AmbientField() {
  return (
    <div className="ambient-field" aria-hidden="true">
      <div className="ambient-geometry ambient-geometry--circle"><span /></div>
      <div className="ambient-geometry ambient-geometry--square"><span /></div>
      <div className="ambient-geometry ambient-geometry--diamond"><span /></div>
    </div>
  );
}

function PageTransitionWipe() {
  return (
    <div className="page-transition-wipe" aria-hidden="true">
      <span className="page-transition-wipe__line" />
    </div>
  );
}

function ArchiveNavigation({ archiveName, language, route, collections, photoMap }) {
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

function SectionIntro({ label, title, english, description }) {
  return (
    <header className="section-intro reveal">
      <p className="section-label">{label}</p>
      <div>
        <h2>{title}</h2>
        {english && <span>{english}</span>}
      </div>
      {description && <p>{description}</p>}
    </header>
  );
}

function CoverDraftingCorners() {
  return (
    <>
      <span className="cover-drafting-frame__corner cover-drafting-frame__corner--start" aria-hidden="true" />
      <span className="cover-drafting-frame__corner cover-drafting-frame__corner--end" aria-hidden="true" />
    </>
  );
}

function DeferredImage({ src, alt = "", className = "", shellClassName = "", showPlaceholder = true, minimumPlaceholderMs = 420, ...imgProps }) {
  const imageRef = useRef(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [placeholderVisible, setPlaceholderVisible] = useState(false);

  useLayoutEffect(() => {
    const image = imageRef.current;
    let cancelled = false;
    let entranceFrame = 0;
    let entranceSettleFrame = 0;
    let entranceTimer = 0;
    let displayFrame = 0;
    let completedFrames = 0;
    let imageReady = false;
    let placeholderReady = !showPlaceholder;

    setIsLoaded(false);
    setPlaceholderVisible(false);

    const clipPathIsComplete = (value) => {
      if (!value || value === "none") return true;
      const match = value.match(/^inset\(([^)]*)\)$/);
      if (!match) return false;
      const values = match[1].split(/\s+round\s+/)[0].match(/-?\d*\.?\d+/g) || [];
      return values.length > 0 && values.every((entry) => Math.abs(Number(entry)) < 0.01);
    };

    const waitForDisplayedImage = () => {
      if (cancelled || !showPlaceholder) return;

      const computed = window.getComputedStyle(image);
      const isComplete = Number(computed.opacity) >= 0.99 && clipPathIsComplete(computed.clipPath);
      completedFrames = isComplete ? completedFrames + 1 : 0;

      if (completedFrames >= 2) {
        setPlaceholderVisible(false);
        return;
      }

      displayFrame = window.requestAnimationFrame(waitForDisplayedImage);
    };

    const startImageReveal = () => {
      if (cancelled || !imageReady || !placeholderReady) return;
      setIsLoaded(true);
      if (showPlaceholder) {
        displayFrame = window.requestAnimationFrame(waitForDisplayedImage);
      }
    };

    if (showPlaceholder) {
      entranceFrame = window.requestAnimationFrame(() => {
        entranceSettleFrame = window.requestAnimationFrame(() => {
          if (cancelled) return;
          setPlaceholderVisible(true);
          entranceTimer = window.setTimeout(() => {
            if (cancelled) return;
            placeholderReady = true;
            startImageReveal();
          }, minimumPlaceholderMs);
        });
      });
    }

    if (!image) {
      return () => {
        cancelled = true;
        window.cancelAnimationFrame(entranceFrame);
        window.cancelAnimationFrame(entranceSettleFrame);
        window.cancelAnimationFrame(displayFrame);
        window.clearTimeout(entranceTimer);
      };
    }

    const finish = () => {
      imageReady = true;
      startImageReveal();
    };

    const finalize = () => {
      if (typeof image.decode !== "function") {
        finish();
        return;
      }
      image.decode().then(finish).catch(finish);
    };

    if (image.complete && image.naturalWidth > 0) {
      finalize();
    } else {
      image.addEventListener("load", finalize);
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(entranceFrame);
      window.cancelAnimationFrame(entranceSettleFrame);
      window.cancelAnimationFrame(displayFrame);
      window.clearTimeout(entranceTimer);
      image.removeEventListener("load", finalize);
    };
  }, [minimumPlaceholderMs, showPlaceholder, src]);

  const resolvedShellClassName = [
    "deferred-image-shell",
    shellClassName,
    showPlaceholder && placeholderVisible ? "is-placeholder-visible" : "",
    isLoaded ? "is-loaded" : "",
    !showPlaceholder ? "without-placeholder" : "",
  ].filter(Boolean).join(" ");

  return (
    <span className={resolvedShellClassName}>
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        className={`${className}${isLoaded ? `${className ? " " : ""}is-loaded` : ""}`}
        {...imgProps}
      />
      {showPlaceholder ? <span className="deferred-image-placeholder" aria-hidden="true" /> : null}
    </span>
  );
}

function HomeHero({ content, collection, heroWork, workCount, onOpen, language, publicNumber }) {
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

function CollectionOverview({ collections, photoMap, language, publicNumberMap }) {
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

function CollectionsPage({ collections, photoMap, language, publicNumberMap }) {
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

function RecentWorks({ works, onOpen, language, publicNumberMap }) {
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

function HomeAbout({ content, language }) {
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

function photoIntrinsicSize(photo) {
  const match = String(photo?.dimensions || "").match(/(\d+)\s*[×xX]\s*(\d+)/);
  if (match) {
    const width = Number.parseInt(match[1], 10);
    const height = Number.parseInt(match[2], 10);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) return { width, height };
  }

  const fallbackByShape = {
    landscape: { width: 4, height: 3 },
    wide: { width: 16, height: 9 },
    square: { width: 1, height: 1 },
    portrait: { width: 4, height: 5 },
  };
  return fallbackByShape[photo?.shape] || fallbackByShape.portrait;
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

function buildExhibitStoryBlocks(exhibit) {
  const groups = (exhibit.photoGroups || []).filter((group) => Array.isArray(group.photoIds) && group.photoIds.length >= 2);
  const groupByPhotoId = new Map();
  groups.forEach((group, groupIndex) => {
    group.photoIds.forEach((photoId) => groupByPhotoId.set(photoId, { group, groupIndex }));
  });

  const renderedGroups = new Set();
  const blocks = [];

  (exhibit.works || []).forEach((workId, position) => {
    const grouped = groupByPhotoId.get(workId);
    if (grouped) {
      if (renderedGroups.has(grouped.group.id)) return;
      renderedGroups.add(grouped.group.id);
      blocks.push({ type: "group", ...grouped, position });
      return;
    }
    blocks.push({ type: "photo", workId, position });
  });

  return blocks;
}

function CollectionPage({ collection, collectionIndex, collectionCount, photoMap, onOpen, onSocialOpen, language, publicNumberMap }) {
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

function ArchivePage({ collections, works, onOpen, language, publicNumberMap }) {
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

function AboutPage({ content, language }) {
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


function formatSocialDate(value, language) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(language === "zh" ? "zh-CN" : "ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function PhotoSocialQuickActions({ photoId, language, onOpenComments, className = "" }) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const quickActionsRef = useRef(null);
  const loadPromiseRef = useRef(null);

  useEffect(() => {
    loadPromiseRef.current = null;
    setSummary(null);
    setLoading(false);
    setLikeBusy(false);
  }, [photoId]);

  const loadSummary = useCallback(async () => {
    if (summary) return summary;
    if (loadPromiseRef.current) return loadPromiseRef.current;
    setLoading(true);
    loadPromiseRef.current = getPhotoSocial(photoId)
      .then((result) => {
        const next = {
          likeCount: Number(result.likeCount) || 0,
          commentCount: Number(result.commentCount) || 0,
          liked: Boolean(result.liked),
        };
        setSummary(next);
        return next;
      })
      .catch(() => null)
      .finally(() => {
        loadPromiseRef.current = null;
        setLoading(false);
      });
    return loadPromiseRef.current;
  }, [photoId, summary]);

  useEffect(() => {
    if (summary) return undefined;
    const element = quickActionsRef.current;
    if (!element) return undefined;

    if (!("IntersectionObserver" in window)) {
      void loadSummary();
      return undefined;
    }

    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void loadSummary();
    }, {
      rootMargin: "300px 0px",
      threshold: 0,
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [loadSummary, summary]);

  const toggleLike = async () => {
    if (likeBusy) return;
    const current = summary || await loadSummary();
    if (!current) return;
    const nextLiked = !current.liked;
    setLikeBusy(true);
    setSummary({
      ...current,
      liked: nextLiked,
      likeCount: Math.max(0, current.likeCount + (nextLiked ? 1 : -1)),
    });
    try {
      const result = await setPhotoLiked(photoId, nextLiked);
      setSummary((latest) => ({
        ...(latest || current),
        liked: Boolean(result.liked),
        likeCount: Number(result.likeCount) || 0,
      }));
    } catch {
      setSummary(current);
    } finally {
      setLikeBusy(false);
    }
  };

  const openComments = () => {
    void loadSummary();
    onOpenComments?.(photoId);
  };

  return (
    <div
      ref={quickActionsRef}
      className={`photo-social-quick${className ? ` ${className}` : ""}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button type="button" className={summary?.liked ? "is-active" : ""} onClick={toggleLike} disabled={likeBusy || loading} aria-pressed={Boolean(summary?.liked)} aria-label={language === "zh" ? (summary?.liked ? "取消点赞" : "点赞") : (summary?.liked ? "いいねを取り消す" : "いいね")}>
        <Heart size={15} weight={summary?.liked ? "fill" : "thin"} />
        {summary && <span>{summary.likeCount}</span>}
      </button>
      <button type="button" onClick={openComments} aria-label={language === "zh" ? "查看评论" : "コメントを見る"}>
        <ChatCircle size={15} weight="thin" />
        {summary && <span>{summary.commentCount}</span>}
      </button>
    </div>
  );
}

function PhotoSocialControls({
  photoId,
  language,
  open,
  onOpenChange,
  showActions = true,
  panelId = "lightbox-social-panel",
  presentation = "side",
  contextPhoto = null,
  contextTitle = "",
}) {
  const [summary, setSummary] = useState({ likeCount: 0, commentCount: 0, liked: false });
  const [comments, setComments] = useState([]);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingComments, setLoadingComments] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [nickname, setNickname] = useState(() => {
    try { return window.localStorage.getItem("hakune-comment-nickname-v1") || ""; } catch { return ""; }
  });
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoadingSummary(true);
    setError("");
    setNotice("");
    getPhotoSocial(photoId, { signal: controller.signal })
      .then((result) => setSummary({
        likeCount: Number(result.likeCount) || 0,
        commentCount: Number(result.commentCount) || 0,
        liked: Boolean(result.liked),
      }))
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(language === "zh" ? "互动服务暂时无法连接" : "リアクションサービスに接続できません");
      })
      .finally(() => setLoadingSummary(false));
    return () => controller.abort();
  }, [photoId, language]);

  useEffect(() => {
    setComments([]);
    setCommentText("");
    setDeletingCommentId("");
    setTurnstileToken("");
    setTurnstileResetKey((value) => value + 1);
    setNotice("");
    setError("");
  }, [photoId]);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    setLoadingComments(true);
    getPhotoComments(photoId, { signal: controller.signal })
      .then((result) => setComments(result.comments || []))
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => setLoadingComments(false));
    return () => controller.abort();
  }, [open, photoId]);

  const toggleLike = async () => {
    if (likeBusy) return;
    const nextLiked = !summary.liked;
    setLikeBusy(true);
    setError("");
    setSummary((current) => ({
      ...current,
      liked: nextLiked,
      likeCount: Math.max(0, current.likeCount + (nextLiked ? 1 : -1)),
    }));
    try {
      const result = await setPhotoLiked(photoId, nextLiked);
      setSummary((current) => ({
        ...current,
        liked: Boolean(result.liked),
        likeCount: Number(result.likeCount) || 0,
      }));
    } catch (requestError) {
      setSummary((current) => ({
        ...current,
        liked: !nextLiked,
        likeCount: Math.max(0, current.likeCount + (nextLiked ? -1 : 1)),
      }));
      setError(requestError.message);
    } finally {
      setLikeBusy(false);
    }
  };

  const deleteOwnComment = async (comment) => {
    if (!comment?.owned || deletingCommentId) return;
    const confirmed = window.confirm(language === "zh" ? "确定删除这条评论吗？删除后无法恢复。" : "このコメントを削除しますか？削除後は元に戻せません。");
    if (!confirmed) return;

    setDeletingCommentId(comment.id);
    setError("");
    setNotice("");
    try {
      const result = await deleteOwnPhotoComment(photoId, comment.id);
      setComments((current) => current.filter((item) => item.id !== comment.id));
      const nextCount = Number(result.commentCount);
      setSummary((current) => ({
        ...current,
        commentCount: Number.isFinite(nextCount) ? nextCount : Math.max(0, current.commentCount - 1),
      }));
      setNotice(language === "zh" ? "评论已删除。" : "コメントを削除しました。");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeletingCommentId("");
    }
  };

  const submitComment = async (event) => {
    event.preventDefault();
    if (commentBusy) return;
    const cleanNickname = nickname.trim();
    const cleanContent = commentText.trim();
    if (cleanNickname.length > 24) {
      setError(language === "zh" ? "昵称最多 24 个字符。" : "名前は24文字以内で入力してください。");
      return;
    }
    if (cleanContent.length < 2 || cleanContent.length > 500) {
      setError(language === "zh" ? "评论需要 2～500 个字符。" : "コメントは2～500文字で入力してください。");
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError(language === "zh" ? "请先完成人机验证。" : "先に認証を完了してください。");
      return;
    }

    setCommentBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await submitPhotoComment(photoId, {
        nickname: cleanNickname,
        content: cleanContent,
        turnstileToken,
      });
      try {
        if (cleanNickname) window.localStorage.setItem("hakune-comment-nickname-v1", cleanNickname);
        else window.localStorage.removeItem("hakune-comment-nickname-v1");
      } catch {}
      setCommentText("");
      setTurnstileToken("");
      setTurnstileResetKey((value) => value + 1);
      if (result.status === "approved") {
        const commentsResult = await getPhotoComments(photoId);
        setComments(commentsResult.comments || []);
        setSummary((current) => ({ ...current, commentCount: Number(commentsResult.commentCount) || current.commentCount + 1 }));
        setNotice(language === "zh" ? "评论已发布。" : "コメントを公開しました。");
      } else {
        setNotice(language === "zh" ? "评论已提交，审核后会公开。" : "コメントを送信しました。審査後に公開されます。");
      }
    } catch (requestError) {
      setError(requestError.message);
      setTurnstileToken("");
      setTurnstileResetKey((value) => value + 1);
    } finally {
      setCommentBusy(false);
    }
  };

  return (
    <>
      {showActions && (
        <div className="lightbox__social-actions">
          <button type="button" className={`lightbox__social-button${summary.liked ? " is-active" : ""}`} onClick={toggleLike} disabled={likeBusy || loadingSummary} aria-pressed={summary.liked} aria-label={language === "zh" ? (summary.liked ? "取消点赞" : "点赞") : (summary.liked ? "いいねを取り消す" : "いいね")}>
            <Heart size={18} weight={summary.liked ? "fill" : "thin"} />
            <span>{summary.likeCount}</span>
          </button>
          <button type="button" className={`lightbox__social-button${open ? " is-active" : ""}`} onClick={() => onOpenChange(!open)} aria-expanded={open} aria-controls={panelId} aria-label={language === "zh" ? "查看评论" : "コメントを見る"}>
            <ChatCircle size={18} weight="thin" />
            <span>{summary.commentCount}</span>
          </button>
        </div>
      )}

      {open && presentation === "modal" && <button type="button" className="lightbox-social__backdrop" onClick={() => onOpenChange(false)} aria-label={language === "zh" ? "关闭评论" : "コメントを閉じる"} />}
      <aside id={panelId} className={`lightbox-social lightbox-social--${presentation}${open ? " is-open" : ""}`} aria-hidden={!open} inert={open ? undefined : ""} role={presentation === "modal" ? "dialog" : undefined} aria-modal={presentation === "modal" ? "true" : undefined} onTouchStart={(event) => event.stopPropagation()} onTouchMove={(event) => event.stopPropagation()} onTouchEnd={(event) => event.stopPropagation()}>
        <header className="lightbox-social__header">
          <div className="lightbox-social__title-group">
            <span>COMMENTS</span>
            <b>{language === "zh" ? "照片留言" : "写真コメント"}</b>
          </div>
          <button type="button" className="icon-button" onClick={() => onOpenChange(false)} aria-label={language === "zh" ? "关闭评论" : "コメントを閉じる"}><X size={20} weight="thin" /></button>
        </header>

        {presentation === "modal" && contextPhoto && (
          <div className="lightbox-social__photo-context">
            <div className="lightbox-social__photo-thumb">
              <DeferredImage src={contextPhoto.thumbSrc || contextPhoto.src} alt="" decoding="async" showPlaceholder={false} />
            </div>
            <div className="lightbox-social__photo-copy">
              <span>{language === "zh" ? "正在评论" : "コメント対象"}</span>
              <b>{contextTitle || (language === "zh" ? "这张照片" : "この写真")}</b>
              <small>{contextPhoto.date || ""}</small>
            </div>
          </div>
        )}

        <div className="lightbox-social__content">
          <section className="lightbox-social__stream" aria-live="polite">
            {loadingComments && (
              <div className="lightbox-social__state-card">
                <p className="lightbox-social__state">{language === "zh" ? "读取评论中…" : "コメントを読み込み中…"}</p>
              </div>
            )}
            {!loadingComments && comments.length === 0 && (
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
                        <time>{formatSocialDate(comment.createdAt, language)}</time>
                        {comment.owned && (
                          <button type="button" className="lightbox-social__delete" onClick={() => deleteOwnComment(comment)} disabled={deletingCommentId === comment.id}>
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

        <form className="lightbox-social__form" onSubmit={submitComment}>
          <div className="lightbox-social__form-header">
            <div>
              <span>{language === "zh" ? "LEAVE A NOTE" : "LEAVE A NOTE"}</span>
              <b>{language === "zh" ? "留下这一帧的感受" : "この一枚にひとこと"}</b>
            </div>
          </div>
          <div className="lightbox-social__field-grid">
            <label className="lightbox-social__field lightbox-social__field--name"><span>{language === "zh" ? "昵称（选填）" : "名前（任意）"}</span><input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={24} autoComplete="nickname" placeholder={language === "zh" ? "留空将显示为匿名" : "空欄の場合は匿名"} /></label>
            <label className="lightbox-social__field lightbox-social__field--comment"><span>{language === "zh" ? "评论" : "コメント"}</span><textarea value={commentText} onChange={(event) => setCommentText(event.target.value)} minLength={2} maxLength={500} rows={4} placeholder={language === "zh" ? "写下关于这张照片的感受" : "この写真について感じたこと"} /></label>
          </div>
          <div className="lightbox-social__form-meta">
            <div className="lightbox-social__hint">{language === "zh" ? "支持多行留言，公开后会显示在这里。" : "複数行のコメントに対応しています。公開されるとここに表示されます。"}</div>
            <div className="lightbox-social__counter">{commentText.length} / 500</div>
          </div>
          <TurnstileWidget siteKey={TURNSTILE_SITE_KEY} language={language} onToken={setTurnstileToken} resetKey={turnstileResetKey} />
          {error && <p className="lightbox-social__message is-error">{error}</p>}
          {notice && <p className="lightbox-social__message is-success">{notice}</p>}
          <button type="submit" className="lightbox-social__submit" disabled={commentBusy}><PaperPlaneRight size={16} weight="thin" /><span>{commentBusy ? (language === "zh" ? "提交中…" : "送信中…") : (language === "zh" ? "提交评论" : "コメントを送信")}</span></button>
        </form>
      </aside>
    </>
  );
}

function Lightbox({ index, works, archiveName, onClose, onMove, language, publicNumberMap }) {
  const work = works[index];
  const touchStart = useRef(null);
  const pinchState = useRef(null);
  const dragState = useRef(null);
  const pointerMovedRef = useRef(false);
  const viewportRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [lightboxState, setLightboxState] = useState("enter");
  const [socialPanelOpen, setSocialPanelOpen] = useState(false);

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    pinchState.current = null;
    dragState.current = null;
  }, []);

  useEffect(() => {
    resetZoom();
    setSocialPanelOpen(false);
    setLightboxState("enter");
    const frame = window.requestAnimationFrame(() => {
      setLightboxState("entered");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [work?.id, resetZoom]);

  useEffect(() => () => {
    window.clearTimeout(closeTimerRef.current);
  }, []);

  const requestClose = useCallback(() => {
    if (lightboxState === "closing") return;
    setLightboxState("closing");
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 280);
  }, [lightboxState, onClose]);

  useEffect(() => {
    document.documentElement.classList.add("lightbox-open");
    document.body.classList.add("lightbox-open");
    return () => {
      document.documentElement.classList.remove("lightbox-open");
      document.body.classList.remove("lightbox-open");
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (socialPanelOpen) {
        if (event.key === "Escape") setSocialPanelOpen(false);
        return;
      }

      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) {
        event.preventDefault();
      }

      if (event.key === "Escape") {
        if (zoom > 1) resetZoom();
        else requestClose();
      }
      if (event.key === "ArrowLeft" && zoom === 1) onMove(-1);
      if (event.key === "ArrowRight" && zoom === 1) onMove(1);
      if ((event.key === "0" || event.key === "Home") && zoom > 1) resetZoom();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onMove, requestClose, resetZoom, socialPanelOpen, zoom]);

  if (!work) return null;

  const publicNumber = publicNumberMap.get(work.id) || String(index + 1).padStart(2, "0");
  const displayTitle = publicPhotoTitle(work, language, publicNumber);
  const displayEnglish = publicPhotoEnglishTitle(work);
  const location = photoLocation(work, language);
  const locationHref = location
    ? `https://api.map.baidu.com/marker?location=${location.latitude},${location.longitude}&title=${encodeURIComponent(location.label || location.coordinateLabel)}&content=${encodeURIComponent(location.coordinateLabel)}&output=html&coord_type=wgs84&src=webapp.hknterminal.top`
    : "";

  const touchDistance = (touches) => {
    if (!touches || touches.length < 2) return 0;
    const deltaX = touches[1].clientX - touches[0].clientX;
    const deltaY = touches[1].clientY - touches[0].clientY;
    return Math.hypot(deltaX, deltaY);
  };

  const touchMidpoint = (touches) => {
    if (!touches || touches.length < 2) return null;
    return {
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    };
  };

  const handleTouchStart = (event) => {
    if (event.touches.length >= 2) {
      const distance = touchDistance(event.touches);
      const midpoint = touchMidpoint(event.touches);
      const viewportRect = viewportRef.current?.getBoundingClientRect();
      if (distance > 0 && midpoint && viewportRect) {
        pinchState.current = {
          distance,
          zoom,
          panX: pan.x,
          panY: pan.y,
          midpointX: midpoint.x,
          midpointY: midpoint.y,
          centerX: viewportRect.left + viewportRect.width / 2,
          centerY: viewportRect.top + viewportRect.height / 2,
        };
        touchStart.current = null;
      }
      return;
    }

    if (event.touches.length === 1 && zoom === 1) {
      touchStart.current = event.touches[0].clientX;
    }
  };

  const handleTouchMove = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const scrollableRegion = target?.closest(".lightbox-social__content, .lightbox__caption");
    if (event.touches.length < 2 && !scrollableRegion) event.preventDefault();

    const pinch = pinchState.current;
    if (event.touches.length < 2 || !pinch) return;
    event.preventDefault();

    const distance = touchDistance(event.touches);
    const midpoint = touchMidpoint(event.touches);
    if (!distance || !midpoint) return;

    const nextZoom = Math.min(4, Math.max(1, pinch.zoom * (distance / pinch.distance)));
    if (nextZoom <= 1) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }

    // Preserve the image point beneath the initial finger midpoint. Moving the
    // midpoint also pans naturally, so the zoom follows the fingers instead of
    // expanding around the viewport center.
    const localX = (pinch.midpointX - pinch.centerX - pinch.panX) / pinch.zoom;
    const localY = (pinch.midpointY - pinch.centerY - pinch.panY) / pinch.zoom;
    const nextPanX = midpoint.x - pinch.centerX - localX * nextZoom;
    const nextPanY = midpoint.y - pinch.centerY - localY * nextZoom;

    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  };

  const handleTouchEnd = (event) => {
    if (pinchState.current) {
      if (event.touches.length < 2) pinchState.current = null;
      touchStart.current = null;
      setZoom((currentZoom) => {
        if (currentZoom >= 1.04) return currentZoom;
        setPan({ x: 0, y: 0 });
        return 1;
      });
      return;
    }

    if (zoom > 1 || touchStart.current === null || !event.changedTouches.length) {
      touchStart.current = null;
      return;
    }
    const distance = event.changedTouches[0].clientX - touchStart.current;
    if (Math.abs(distance) > 48) onMove(distance > 0 ? -1 : 1);
    touchStart.current = null;
  };

  const handleWheel = (event) => {
    event.preventDefault();
    const nextZoom = Math.min(4, Math.max(1, zoom + (event.deltaY < 0 ? 0.35 : -0.35)));
    setZoom(nextZoom);
    if (nextZoom === 1) setPan({ x: 0, y: 0 });
  };

  const handleLightboxWheelCapture = (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const scrollableRegion = target?.closest(".lightbox-social__content, .lightbox__caption");

    if (scrollableRegion) {
      const canScrollUp = scrollableRegion.scrollTop > 0;
      const canScrollDown = scrollableRegion.scrollTop + scrollableRegion.clientHeight < scrollableRegion.scrollHeight - 1;
      if ((event.deltaY < 0 && canScrollUp) || (event.deltaY > 0 && canScrollDown)) return;
    }

    event.preventDefault();
  };

  const handlePointerDown = (event) => {
    pointerMovedRef.current = false;
    if (zoom <= 1 || event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event) => {
    const drag = dragState.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startX;
    const deltaY = event.clientY - drag.startY;
    if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) pointerMovedRef.current = true;
    setPan({ x: drag.panX + deltaX, y: drag.panY + deltaY });
  };

  const stopDragging = (event) => {
    if (!dragState.current) return;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    dragState.current = null;
    setIsDragging(false);
  };



  return (
    <div
      className={`lightbox lightbox--${lightboxState}${zoom > 1 ? " is-zoomed" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${displayTitle} — ${displayEnglish}`}
      onWheelCapture={handleLightboxWheelCapture}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div className="lightbox__top">
        <span>{archiveName}</span>
        <span>{String(index + 1).padStart(2, "0")} / {String(works.length).padStart(2, "0")}</span>
        <div className="lightbox__top-actions">
          <PhotoSocialControls photoId={work.id} language={language} open={socialPanelOpen} onOpenChange={setSocialPanelOpen} />
          <button type="button" className="icon-button" onClick={requestClose} aria-label="关闭全屏查看"><X size={22} weight="thin" /></button>
        </div>
      </div>
      <div className="lightbox__stage">
        <button type="button" className="icon-button lightbox__previous" onClick={() => onMove(-1)} aria-label="上一张作品" disabled={zoom > 1}><ArrowLeft size={24} weight="thin" /></button>
        <div
          ref={viewportRef}
          className={`lightbox__image-viewport${isDragging ? " is-dragging" : ""}`}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={stopDragging}
          onPointerCancel={stopDragging}
        >
          <DeferredImage
            src={work.src}
            alt={work.alt || `${displayTitle}，${work.date}`}
            draggable="false"
            shellClassName="deferred-image-shell--lightbox"
            showPlaceholder={false}
            style={{
              "--lightbox-pan-x": `${pan.x}px`,
              "--lightbox-pan-y": `${pan.y}px`,
              "--lightbox-zoom": zoom,
            }}
          />
          {zoom > 1 && (
            <span className="lightbox__zoom-status" aria-hidden="true">{Math.round(zoom * 100)}%</span>
          )}
        </div>
        <button type="button" className="icon-button lightbox__next" onClick={() => onMove(1)} aria-label="下一张作品" disabled={zoom > 1}><ArrowRight size={24} weight="thin" /></button>
      </div>
      <div className="lightbox__caption has-location">
        <div className="lightbox__identity">
          <p className="lightbox__identity-title" lang={language === "zh" ? "zh-CN" : "ja"}>{displayTitle}</p>
          {displayEnglish && <p className="lightbox__identity-en">{displayEnglish}</p>}
          {localizedPhotoDescription(work, language).trim() && (
            <p className="lightbox__description" lang={language === "zh" ? "zh-CN" : "ja"}>{localizedPhotoDescription(work, language)}</p>
          )}
        </div>
        <dl className="lightbox__metadata">
          <div><dt>CAPTURE</dt><dd>{work.capturedAt || work.date}</dd></div>
          <div><dt>FOCAL LENGTH</dt><dd>{[work.focal35 && `${work.focal35} EQ.`, work.focal].filter(Boolean).join(" / ") || "—"}</dd></div>
          <div><dt>APERTURE</dt><dd>{work.aperture || "—"}</dd></div>
          <div><dt>EXPOSURE / FILE</dt><dd>{[work.shutter, work.iso, work.dimensions].filter(Boolean).join(" / ") || "—"}</dd></div>
        </dl>
        <section className="lightbox__location" aria-label={language === "zh" ? "照片拍摄坐标" : "写真の撮影座標"}>
          <div className="lightbox__location-meta">
            <span className="lightbox__location-label">LOCATION</span>
            {location ? (
              <a
                className="lightbox__location-link"
                href={locationHref}
                target="_blank"
                rel="noreferrer"
                aria-label={(language === "zh" ? "在地图中查看坐标：" : "地図で座標を見る：") + location.coordinateLabel}
              >
                {location.coordinateLabel}
              </a>
            ) : (
              <span className="lightbox__location-empty">{language === "zh" ? "无信息" : "情報なし"}</span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function App() {
  const [content, setContent] = useState(portfolioContent);
  const contentRef = useRef(content);
  const [activeIndex, setActiveIndex] = useState(null);
  const [externalSocialPhotoId, setExternalSocialPhotoId] = useState(null);
  const [externalSocialOpen, setExternalSocialOpen] = useState(false);
  const externalSocialCloseTimerRef = useRef(null);
  const activeIndexRef = useRef(null);
  const lightboxHistoryRef = useRef(null);
  const [previewCollectionId, setPreviewCollectionId] = useState(null);
  const [language, setLanguage] = useState(() => {
    try {
      const storedLanguage = window.localStorage.getItem("hakune-language-v4");
      return storedLanguage === "zh" || storedLanguage === "ja" ? storedLanguage : "zh";
    } catch {
      return "zh";
    }
  });
  const [themeMode, setThemeMode] = useState(() => {
    try {
      return normalizeThemeMode(window.localStorage.getItem("hakune-theme-mode-v2"), "light");
    } catch {
      return "light";
    }
  });
  const [route, setRoute] = useState(routeFromHash);
  const routeRef = useRef(route);
  const motionRootRef = useRef(null);
  const isStudioPreview = useMemo(() => new URLSearchParams(window.location.search).has("studioPreview"), []);
  const resolvedTheme = useMemo(() => resolveThemeTokens(content.theme, themeMode), [content.theme, themeMode]);

  const visibleCollections = useMemo(() => {
    const published = content.collections.filter((item) => item.status !== "draft" && item.exhibits.length > 0);
    if (!isStudioPreview || !previewCollectionId) return published;
    const focused = content.collections.find((item) => item.id === previewCollectionId);
    return focused?.status === "draft" && focused.exhibits.length > 0 ? [focused] : published;
  }, [content.collections, isStudioPreview, previewCollectionId]);

  const defaultCollection = useMemo(() => findActiveCollection(content, visibleCollections), [content, visibleCollections]);
  const photoMap = useMemo(() => new Map(content.photos.map((photo) => [photo.id, photo])), [content.photos]);
  const works = useMemo(
    () => publicPhotoIds(content, visibleCollections).map((id) => photoMap.get(id)).filter(Boolean),
    [content, visibleCollections, photoMap],
  );
  const publicNumberMap = useMemo(
    () => createPublicPhotoNumberMap(content, visibleCollections),
    [content, visibleCollections],
  );
  const recentWorks = useMemo(() => [...works].sort((left, right) => photoTimestamp(right) - photoTimestamp(left)).slice(0, 6), [works]);
  const heroWork = photoMap.get(content.site.heroPhotoId) || photoMap.get(defaultCollection?.coverPhotoId) || recentWorks[0] || works[0];
  const heroNumber = publicNumberMap.get(heroWork?.id)
    || String(Math.max(0, content.photos.findIndex((photo) => photo.id === heroWork?.id)) + 1).padStart(2, "0");
  const lightboxWorks = useMemo(
    () => heroWork && !works.some((work) => work.id === heroWork.id) ? [heroWork, ...works] : works,
    [heroWork, works],
  );
  const workIndexMap = useMemo(() => new Map(lightboxWorks.map((work, index) => [work.id, index])), [lightboxWorks]);
  const lightboxNumberMap = useMemo(() => {
    if (!heroWork || publicNumberMap.has(heroWork.id)) return publicNumberMap;
    const next = new Map(publicNumberMap);
    next.set(heroWork.id, heroNumber);
    return next;
  }, [heroNumber, heroWork, publicNumberMap]);
  const activeCollection = visibleCollections.find((collection) => collection.id === route.id) || defaultCollection;

  const handleInternalRouteClick = useCallback((event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest?.("a[href]");
    if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;

    const href = anchor.getAttribute("href");
    if (!href || !href.startsWith("#")) return;

    const rawHash = href.replace(/^#/, "");
    const isApplicationRoute = !rawHash
      || rawHash === "top"
      || ["collections", "recent", "/collections", "/archive", "/about"].includes(rawHash)
      || rawHash.startsWith("/collection/");
    if (!isApplicationRoute) return;

    const nextRoute = routeFromHashValue(href);
    if (isSameRenderedRoute(routeRef.current, nextRoute)) return;

    // Updating location.hash directly lets mobile browsers jump the old page
    // to the target anchor before the transition cover is visible. pushState
    // changes the URL without native scrolling, then the existing transition
    // pipeline receives one synthetic hashchange event.
    event.preventDefault();
    const oldURL = window.location.href;
    const nextURL = new URL(oldURL);
    nextURL.hash = href;
    window.history.pushState(window.history.state, "", nextURL);

    const hashEvent = typeof HashChangeEvent === "function"
      ? new HashChangeEvent("hashchange", { oldURL, newURL: nextURL.href })
      : new Event("hashchange");
    window.dispatchEvent(hashEvent);
  }, []);

  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let sequence = 0;
    let phaseTimer = null;
    let contentMotionFrame = null;

    const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
    const preventScroll = (event) => event.preventDefault();
    const preventScrollKey = (event) => {
      const activeTag = document.activeElement?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(activeTag)) return;
      if (scrollKeys.has(event.key)) event.preventDefault();
    };
    const lockScroll = () => {
      window.addEventListener("wheel", preventScroll, { passive: false });
      window.addEventListener("touchmove", preventScroll, { passive: false });
      window.addEventListener("keydown", preventScrollKey);
    };
    const unlockScroll = () => {
      window.removeEventListener("wheel", preventScroll);
      window.removeEventListener("touchmove", preventScroll);
      window.removeEventListener("keydown", preventScrollKey);
    };

    const commitRoute = (nextRoute) => {
      flushSync(() => setRoute(nextRoute));
      routeRef.current = nextRoute;
    };

    const cancelContentMotionRelease = () => {
      if (contentMotionFrame !== null) {
        window.cancelAnimationFrame(contentMotionFrame);
        contentMotionFrame = null;
      }
    };

    const releaseContentMotion = (immediate = false) => {
      const root = document.documentElement;
      cancelContentMotionRelease();
      if (immediate) {
        delete root.dataset.pageContentMotion;
        notifyContentMotionReleased();
        return;
      }
      contentMotionFrame = window.requestAnimationFrame(() => {
        contentMotionFrame = window.requestAnimationFrame(() => {
          delete root.dataset.pageContentMotion;
          notifyContentMotionReleased();
          contentMotionFrame = null;
        });
      });
    };

    const clearTransitionState = ({ releaseMotion = true, immediate = false } = {}) => {
      const root = document.documentElement;
      delete root.dataset.pageTransitionActive;
      delete root.dataset.pageTransitionDirection;
      delete root.dataset.pageTransitionPhase;
      document.body.classList.remove("page-transition-open");
      unlockScroll();
      if (releaseMotion) releaseContentMotion(immediate);
    };

    const beginTransitionState = (direction) => {
      const root = document.documentElement;
      cancelContentMotionRelease();
      root.dataset.pageContentMotion = "paused";
      document.body.classList.add("page-transition-open");
      lockScroll();
      root.dataset.pageTransitionActive = "true";
      root.dataset.pageTransitionDirection = direction;
      root.dataset.pageTransitionPhase = "sweep";
    };

    const wait = (duration) => new Promise((resolve) => {
      phaseTimer = window.setTimeout(resolve, duration);
    });

    const waitForPaint = () => new Promise((resolve) => {
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve));
    });

    const handleHashChange = async () => {
      const nextRoute = routeFromHash();
      const currentRoute = routeRef.current;
      const samePage = currentRoute.page === nextRoute.page && currentRoute.id === nextRoute.id;
      const canAnimate = !samePage && !isStudioPreview && !reducedMotion.matches;

      sequence += 1;
      const currentSequence = sequence;
      if (phaseTimer !== null) window.clearTimeout(phaseTimer);

      if (!canAnimate) {
        clearTransitionState();
        commitRoute(nextRoute);
        return;
      }

      clearTransitionState({ releaseMotion: false });
      beginTransitionState(pageTransitionDirection(currentRoute, nextRoute));

      // 先让红线穿过旧页面。此时 React 路由尚未改变。
      await wait(320);
      if (currentSequence !== sequence) return;

      // 从中线向上下铺开纸色遮罩，完整盖住旧页面。
      document.documentElement.dataset.pageTransitionPhase = "cover";
      await wait(420);
      if (currentSequence !== sequence) return;

      // 只有遮罩完全覆盖屏幕后才切换页面，用户看不到瞬切。
      commitRoute(nextRoute);
      await waitForPaint();
      if (currentSequence !== sequence) return;

      // 新页面就绪后，整层纸色遮罩直接淡出；不再从中线反向收回。
      document.documentElement.dataset.pageTransitionPhase = "reveal";
      await wait(420);

      if (currentSequence === sequence) clearTransitionState();
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => {
      sequence += 1;
      if (phaseTimer !== null) window.clearTimeout(phaseTimer);
      cancelContentMotionRelease();
      window.removeEventListener("hashchange", handleHashChange);
      clearTransitionState({ immediate: true });
    };
  }, [isStudioPreview]);

  useEffect(() => {
    try {
      window.localStorage.setItem("hakune-language-v4", language);
    } catch {
      // Storage can be unavailable in private browsing; the current session still works.
    }
    document.documentElement.lang = language === "zh" ? "zh-CN" : "ja";
  }, [language]);

  useLayoutEffect(() => {
    const mode = normalizeThemeMode(themeMode, "light");
    const root = document.documentElement;

    try {
      window.localStorage.setItem("hakune-theme-mode-v2", mode);
    } catch {
      // Ignore storage failures; the current session still reflects the choice.
    }

    root.dataset.themeMode = mode;
    root.style.colorScheme = mode;
    root.style.setProperty("--paper", resolvedTheme.paper);
    root.style.setProperty("--ink", resolvedTheme.ink);
    root.style.setProperty("--muted", resolvedTheme.muted);
    root.style.setProperty("--accent", resolvedTheme.accent);
    root.style.setProperty("--ambient-opacity", String(resolvedTheme.ambientOpacity));
    root.style.setProperty("--ambient-duration", `${resolvedTheme.motionSeconds}s`);
  }, [themeMode, resolvedTheme]);

  useEffect(() => {
    const customTitle = String(content.site.browserTitle || "").trim();
    const archiveName = String(content.site.archiveName || "HAKUNE ARCHIVE").trim();
    const title = customTitle || `${archiveName} — 写真作品集`;
    const description = siteShareDescription(content.site);

    document.title = title;
    setDocumentMeta('meta[name="description"]', { name: "description" }, description);
    setDocumentMeta('meta[property="og:title"]', { property: "og:title" }, title);
    setDocumentMeta('meta[property="og:description"]', { property: "og:description" }, description);
    setDocumentMeta('meta[property="og:type"]', { property: "og:type" }, "website");
    setDocumentMeta('meta[name="twitter:title"]', { name: "twitter:title" }, title);
    setDocumentMeta('meta[name="twitter:description"]', { name: "twitter:description" }, description);
  }, [content.site.archiveName, content.site.browserTitle, content.site.shareDescription]);

  useEffect(() => {
    setDocumentFavicon(content.site.faviconSrc);
  }, [content.site.faviconSrc]);

  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  useEffect(() => {
    setExternalSocialOpen(false);
    setExternalSocialPhotoId(null);
    if (externalSocialCloseTimerRef.current) {
      window.clearTimeout(externalSocialCloseTimerRef.current);
      externalSocialCloseTimerRef.current = null;
    }
  }, [route.page, route.id]);

  useEffect(() => () => {
    if (externalSocialCloseTimerRef.current) window.clearTimeout(externalSocialCloseTimerRef.current);
  }, []);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useLayoutEffect(() => {
    positionRoute(route, "auto");
  }, [route.page, route.id, route.anchor]);

  useEffect(() => {
    let channel;

    const openCollectionRoute = (collectionId) => {
      if (!collectionId) return;
      window.location.hash = `/collection/${encodeURIComponent(collectionId)}`;
    };

    const focusPhoto = (photoId, sourceContent = contentRef.current, preferredCollectionId = null) => {
      if (!photoId) return;
      const preferred = sourceContent.collections.find((collection) => collection.id === preferredCollectionId && collection.photoIds.includes(photoId));
      const owner = preferred
        || sourceContent.collections.find((collection) => collection.exhibits.some((exhibit) => exhibit.works.includes(photoId)))
        || sourceContent.collections.find((collection) => collection.photoIds.includes(photoId));
      if (owner) openCollectionRoute(owner.id);
      else window.location.hash = "/archive";
      window.setTimeout(() => {
        document.querySelector(`[data-photo-id="${CSS.escape(photoId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 180);
    };

    const focusCategory = (categoryId) => {
      if (!categoryId) return;
      openCollectionRoute(categoryId);
      window.setTimeout(() => {
        document.querySelector(`[data-category-id="${CSS.escape(categoryId)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 140);
    };

    const handlePreview = (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "hakune-preview" && event.data.content) {
        setContent(event.data.content);
        setPreviewCollectionId(event.data.previewCollectionId || null);
        if (event.data.focusPhotoId) focusPhoto(event.data.focusPhotoId, event.data.content, event.data.previewCollectionId);
        else if (event.data.focusCategoryId) focusCategory(event.data.focusCategoryId);
        else if (!event.data.previewCollectionId) window.location.hash = "top";
      }
      if (event.data?.type === "hakune-preview-focus") focusPhoto(event.data.photoId);
    };

    if (import.meta.env.DEV && !isStudioPreview) {
      fetch("/__studio/content", { cache: "no-store" })
        .then((response) => response.ok ? response.json() : null)
        .then((latest) => { if (latest) setContent(latest); })
        .catch(() => {});
    }

    if (import.meta.env.DEV && "BroadcastChannel" in window) {
      channel = new BroadcastChannel("hakune-studio-content");
      channel.addEventListener("message", (event) => {
        if (event.data?.type === "saved" && event.data.content) setContent(event.data.content);
      });
    }

    window.addEventListener("message", handlePreview);
    return () => {
      window.removeEventListener("message", handlePreview);
      channel?.close();
    };
  }, [isStudioPreview]);

  useLayoutEffect(() => {
    const root = motionRootRef.current;
    if (!root) return undefined;

    const controller = createRevealController(root);
    controller.start();
    return () => controller.destroy();
  }, [route.page, route.id, route.anchor, content]);

  useEffect(() => {
    const updateProgress = () => {
      const root = document.documentElement;
      const stableViewportHeight = Number.parseFloat(getComputedStyle(root).getPropertyValue("--stable-viewport-height"));
      const viewportHeight = Number.isFinite(stableViewportHeight) && stableViewportHeight > 0
        ? stableViewportHeight
        : window.innerHeight;
      const height = root.scrollHeight - viewportHeight;
      root.style.setProperty("--scroll-progress", String(height > 0 ? Math.min(1, Math.max(0, window.scrollY / height)) : 0));
    };
    updateProgress();
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("orientationchange", updateProgress, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateProgress);
      window.removeEventListener("orientationchange", updateProgress);
    };
  }, [route]);

  useEffect(() => {
    const handleLightboxPopState = () => {
      if (activeIndexRef.current === null || !lightboxHistoryRef.current) return;
      activeIndexRef.current = null;
      lightboxHistoryRef.current = null;
      setActiveIndex(null);
    };

    window.addEventListener("popstate", handleLightboxPopState);
    return () => window.removeEventListener("popstate", handleLightboxPopState);
  }, []);

  const openExternalSocial = useCallback((photoId) => {
    if (!photoId) return;
    if (externalSocialCloseTimerRef.current) {
      window.clearTimeout(externalSocialCloseTimerRef.current);
      externalSocialCloseTimerRef.current = null;
    }
    setExternalSocialOpen(false);
    setExternalSocialPhotoId(photoId);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setExternalSocialOpen(true));
    });
  }, []);

  const closeExternalSocial = useCallback(() => {
    setExternalSocialOpen(false);
    if (externalSocialCloseTimerRef.current) window.clearTimeout(externalSocialCloseTimerRef.current);
    externalSocialCloseTimerRef.current = window.setTimeout(() => {
      setExternalSocialPhotoId(null);
      externalSocialCloseTimerRef.current = null;
    }, 300);
  }, []);

  const openWork = useCallback((photoId) => {
    setExternalSocialOpen(false);
    setExternalSocialPhotoId(null);
    const index = workIndexMap.get(photoId);
    if (index === undefined) return;

    if (activeIndexRef.current === null && !isStudioPreview) {
      const marker = `hakune-lightbox-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.history.pushState({ ...window.history.state, hakuneLightbox: marker }, "", window.location.href);
      lightboxHistoryRef.current = marker;
    }

    activeIndexRef.current = index;
    setActiveIndex(index);
  }, [isStudioPreview, workIndexMap]);

  const closeLightbox = useCallback(() => {
    const marker = lightboxHistoryRef.current;
    activeIndexRef.current = null;
    lightboxHistoryRef.current = null;
    setActiveIndex(null);

    if (marker && window.history.state?.hakuneLightbox === marker) {
      window.history.back();
    }
  }, []);

  const moveLightbox = useCallback((direction) => {
    if (!lightboxWorks.length) return;
    setActiveIndex((current) => {
      const next = (current + direction + lightboxWorks.length) % lightboxWorks.length;
      activeIndexRef.current = next;
      return next;
    });
  }, [lightboxWorks.length]);

  if (!defaultCollection || !heroWork) return <main className="empty-archive">当前没有可展示的摄影分类。</main>;

  const contactEmail = String(content.site.contactEmail || "2228055359@qq.com").trim();
  const themeStyle = {
    "--paper": resolvedTheme.paper,
    "--ink": resolvedTheme.ink,
    "--muted": resolvedTheme.muted,
    "--accent": resolvedTheme.accent,
    "--ambient-opacity": resolvedTheme.ambientOpacity,
    "--ambient-duration": `${resolvedTheme.motionSeconds}s`,
  };

  return (
    <div className="site-shell" style={themeStyle} data-theme-mode={themeMode} onClickCapture={handleInternalRouteClick}>
      <div className="reading-progress" aria-hidden="true" />
      <AmbientField />
      <PageTransitionWipe />
      <ArchiveNavigation
        archiveName={content.site.archiveName}
        language={language}
        route={route}
        collections={visibleCollections}
        photoMap={photoMap}
      />
      <div className="site-preference-controls">
        <LanguageSwitcher language={language} onChange={setLanguage} />
        {!isStudioPreview && <ThemeModeSwitcher mode={themeMode} onChange={setThemeMode} language={language} />}
      </div>

      <div ref={motionRootRef} className={`page-transition-layer page-transition-layer--${route.page} motion-root`} key={`${route.page}-${route.id || ""}`}>
        {route.page === "home" && (
          <main className="home-page">
            <HomeHero content={content} collection={defaultCollection} heroWork={heroWork} workCount={works.length} onOpen={openWork} language={language} publicNumber={heroNumber} />
            <CollectionOverview collections={visibleCollections} photoMap={photoMap} language={language} publicNumberMap={publicNumberMap} />
            <RecentWorks works={recentWorks} onOpen={openWork} language={language} publicNumberMap={publicNumberMap} />
            <HomeAbout content={content} language={language} />
          </main>
        )}

        {route.page === "collections" && (
          <CollectionsPage
            collections={visibleCollections}
            photoMap={photoMap}
            language={language}
            publicNumberMap={publicNumberMap}
          />
        )}

        {route.page === "collection" && activeCollection && (
          <CollectionPage
            collection={activeCollection}
            collectionIndex={Math.max(0, visibleCollections.findIndex((collection) => collection.id === activeCollection.id))}
            collectionCount={visibleCollections.length}
            photoMap={photoMap}
            onOpen={openWork}
            onSocialOpen={openExternalSocial}
            language={language}
            publicNumberMap={publicNumberMap}
          />
        )}

        {route.page === "archive" && <ArchivePage collections={visibleCollections} works={[...works].sort((left, right) => photoTimestamp(right) - photoTimestamp(left))} onOpen={openWork} language={language} publicNumberMap={publicNumberMap} />}
        {route.page === "about" && <AboutPage content={content} language={language} />}

        <footer className="site-footer reveal">
          <a href="#top">{content.site.archiveName}</a>
          <p>{language === "zh" ? content.site.footerTextZh || content.site.footerText : content.site.footerText}</p>
          {contactEmail && <a className="site-footer__contact" href={`mailto:${contactEmail}`}>{contactEmail}</a>}
          <p>{content.site.copyright}</p>
        </footer>
      </div>

      {externalSocialPhotoId && activeIndex === null && (
        <PhotoSocialControls
          key={`page-social-${externalSocialPhotoId}`}
          photoId={externalSocialPhotoId}
          language={language}
          open={externalSocialOpen}
          onOpenChange={(nextOpen) => {
            if (nextOpen) setExternalSocialOpen(true);
            else closeExternalSocial();
          }}
          showActions={false}
          panelId="page-social-panel"
          presentation="modal"
          contextPhoto={photoMap.get(externalSocialPhotoId)}
          contextTitle={publicPhotoTitle(photoMap.get(externalSocialPhotoId), language, publicNumberMap.get(externalSocialPhotoId))}
        />
      )}
      {activeIndex !== null && <Lightbox index={activeIndex} works={lightboxWorks} archiveName={content.site.archiveName} onClose={closeLightbox} onMove={moveLightbox} language={language} publicNumberMap={lightboxNumberMap} />}
    </div>
  );
}
