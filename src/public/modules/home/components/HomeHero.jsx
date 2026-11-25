import { ArrowDownRight } from "@phosphor-icons/react";
import {
  asDateTime,
  localizedField,
  localizedName,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../../photo-utils";
import { smoothScrollToSection } from "../../../route-utils";
import { CoverDraftingCorners, DeferredImage } from "../../shared/index.js";
import { resolveHeroCoverPreset } from "../utils/hero-cover.js";

export function HomeHero({ content, collection, heroWork, workCount, onOpen, onResume, resumeTarget, language, publicNumber }) {
  const displayTitle = publicPhotoTitle(heroWork, language, publicNumber);
  const displayEnglish = publicPhotoEnglishTitle(heroWork);
  const updatedDate = new Date(Math.max(Date.parse(content.site.updatedAt) || 0, import.meta.env.SITE_BUILT_AT))
    .toLocaleDateString("en-GB", { timeZone: "Asia/Shanghai" }).replaceAll("/", ".");

  const heroTitleLines = String(localizedField(content.site, "heroTitle", language) || "").split(/\r?\n/);
  const heroEnglishTitleLines = String(content.site.heroTitleEn || "").split(/\r?\n/);

  return (
    <section className={`hero hero--${resolveHeroCoverPreset(content.site.heroCoverPreset)}`} id="top" aria-labelledby="hero-title">
      <div className="hero__copy reveal">
        <p className="hero__eyebrow" lang={language === "zh" ? "zh-CN" : "ja"}>
          {language === "zh" ? content.site.heroEyebrowZh || content.site.heroEyebrow : content.site.heroEyebrow}
        </p>
        <h1 id="hero-title" lang={language === "zh" ? "zh-CN" : "ja"}>
          {heroTitleLines.map((line, index) => (
            <span key={`${line}-${index}`}>
              {line}
              {index < heroTitleLines.length - 1 && <br />}
            </span>
          ))}
        </h1>
        <p className="hero__title-en">
          {heroEnglishTitleLines.map((line, index) => (
            <span key={`${line}-${index}`}>
              {line}
              {index < heroEnglishTitleLines.length - 1 && <br />}
            </span>
          ))}
        </p>
        <div className="hero__actions">
          <a className="hero__action" href="#collections" onClick={(event) => smoothScrollToSection(event, "collections")}>
            <span>
              <b lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.heroActionZh || content.site.heroAction : content.site.heroAction}</b>
              <small>{content.site.heroActionEn}</small>
            </span>
            <ArrowDownRight size={22} weight="thin" />
          </a>
          {resumeTarget && (
            <button type="button" data-ui-sound="navigate" className="hero__action hero__action--resume" onClick={onResume}>
              <span>
                <b>{language === "zh" ? "继续观看" : "続きを見る"}</b>
                <small>
                  {localizedField(resumeTarget.collection, "title", language).replace(/\n/g, " ")}
                  {resumeTarget.exhibit ? ` · ${localizedName(resumeTarget.exhibit, language)}` : ""}
                  {` · PHOTO ${resumeTarget.publicNumber}`}
                </small>
              </span>
              <ArrowDownRight size={22} weight="thin" />
            </button>
          )}
        </div>
      </div>

      <div className="hero__image cover-drafting-frame reveal" data-photo-id={heroWork.id}>
        <CoverDraftingCorners />
        <button
          type="button"
          className="cover-drafting-frame__media"
          onClick={() => onOpen(heroWork.id)}
          aria-label={language === "ja" ? `写真 ${publicNumber} を全画面で表示：${displayTitle}` : `全屏查看作品 ${publicNumber}：${displayTitle}`}
        >
          <DeferredImage src={heroWork.src} alt={heroWork.alt || displayTitle} fetchPriority="high" />
        </button>
      </div>

      <div className="hero__caption reveal">
        <span>{displayTitle}{displayEnglish ? ` / ${displayEnglish}` : ""}</span>
        <time dateTime={asDateTime(heroWork.date)}>{heroWork.date}</time>
      </div>

      <dl className="hero__facts reveal">
        <div><dt>ARCHIVE</dt><dd>{localizedField(collection, "statusLabel", language)}</dd></div>
        <div><dt>UPDATED</dt><dd>{updatedDate}</dd></div>
        <div><dt>WORKS</dt><dd>{String(workCount).padStart(2, "0")} PHOTOGRAPHS</dd></div>
      </dl>
    </section>
  );
}
