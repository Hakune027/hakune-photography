import { ArrowDownRight } from "@phosphor-icons/react";
import { localizedAboutLabel } from "../../../photo-utils";
import { DeferredImage } from "../../shared/index.js";

export function HomeAbout({ content, language }) {
  const avatarSrc = String(content.site.aboutAvatarSrc || "").trim();
  const avatarAlt = String(content.site.aboutAvatarAlt || content.site.aboutName || "").trim();

  return (
    <section className="about-preview" aria-labelledby="about-preview-title">
      <p className="section-label">{localizedAboutLabel(content.site, language)}</p>
      <div className={`about-preview__copy reveal${avatarSrc ? " has-avatar" : ""}`}>
        <p className="about-preview__lead" lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutLeadZh || content.site.aboutLead : content.site.aboutLead}</p>
        <div className="about-preview__main">
          <h2 id="about-preview-title">{content.site.aboutName}</h2>
          <p lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutZh || content.site.aboutJa : content.site.aboutJa}</p>
          <a className="text-link" data-weather-surface="bottom" href="#/about"><span>{language === "zh" ? "了解更多" : "紹介を見る"}</span><ArrowDownRight size={18} weight="thin" /></a>
        </div>
        {avatarSrc && (
          <figure className="about-preview__portrait" data-weather-surface="top">
            <DeferredImage src={avatarSrc} alt={avatarAlt} decoding="async" showPlaceholder={false} />
          </figure>
        )}
      </div>
    </section>
  );
}
