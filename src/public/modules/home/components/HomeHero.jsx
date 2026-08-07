import { ArrowDownRight } from "@phosphor-icons/react";
import {
  asDateTime,
  localizedField,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../../photo-utils";
import { smoothScrollToSection } from "../../../route-utils";
import { CoverDraftingCorners, DeferredImage } from "../../../shared-components";
import { resolveHeroCoverPreset } from "../utils/hero-cover.js";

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
