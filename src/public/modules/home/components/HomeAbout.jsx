import { ArrowDownRight } from "@phosphor-icons/react";
import { localizedAboutLabel } from "../../../photo-utils";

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
