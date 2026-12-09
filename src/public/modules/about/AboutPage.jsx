import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight } from "@phosphor-icons/react";
import { localizedAboutLabel } from "../../photo-utils";
import { AboutMascot, DeferredImage, LoupeTitle } from "../shared/index.js";
import { copyTextToClipboard } from "../../clipboard-utils";

export function AboutPage({ content, language }) {
  const avatarSrc = String(content.site.aboutAvatarSrc || "").trim();
  const avatarAlt = String(content.site.aboutAvatarAlt || content.site.aboutName || "").trim();
  const contactEmail = String(content.site.contactEmail || "2228055359@qq.com").trim();
  const indexSiteUrl = "https://nav.hknterminal.top";
  const [emailCopied, setEmailCopied] = useState(false);
  const copyResetTimerRef = useRef(null);

  useEffect(() => () => {
    if (copyResetTimerRef.current) window.clearTimeout(copyResetTimerRef.current);
  }, []);

  const handleEmailCopy = async () => {
    const copied = await copyTextToClipboard(contactEmail);
    if (!copied) return;

    setEmailCopied(true);
    if (copyResetTimerRef.current) window.clearTimeout(copyResetTimerRef.current);
    copyResetTimerRef.current = window.setTimeout(() => {
      setEmailCopied(false);
      copyResetTimerRef.current = null;
    }, 1600);
  };

  return (
    <main className="about-page" id="about" aria-labelledby="about-title">
      <div className="about-page__heading reveal">
        <p className="section-label">{localizedAboutLabel(content.site, language)}</p>
        <p className="about-page__lead" lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutLeadZh || content.site.aboutLead : content.site.aboutLead}</p>
      </div>
      <div className="about-page__body reveal">
        <section className={`about-page__identity${avatarSrc ? " has-avatar" : ""}`}>
          {avatarSrc && (
            <figure className="about-page__portrait" data-weather-surface="top">
              <span className="about-page__portrait-frame" aria-hidden="true" />
              <span className="about-page__portrait-corner" aria-hidden="true" />
              <DeferredImage src={avatarSrc} alt={avatarAlt} decoding="async" showPlaceholder={false} />
            </figure>
          )}
          <LoupeTitle id="about-title" lines={content.site.aboutName} />
          <AboutMascot language={language} />
        </section>
        <div className="about-page__copy">
          <p lang={language === "zh" ? "zh-CN" : "ja"}>{language === "zh" ? content.site.aboutZh || content.site.aboutJa : content.site.aboutJa}</p>
          <p>{content.site.aboutEn}</p>
        </div>
        {contactEmail && (
          <button
            className={`about-page__contact${emailCopied ? " is-copied" : ""}`}
            data-weather-surface="bottom"
            type="button"
            onClick={handleEmailCopy}
            aria-label={language === "zh" ? `复制邮箱 ${contactEmail}` : `メールアドレス ${contactEmail} をコピー`}
            title={language === "zh" ? "点击复制邮箱" : "クリックしてメールアドレスをコピー"}
          >
            <span aria-live="polite">{emailCopied ? (language === "zh" ? "已复制" : "コピー済み") : (language === "zh" ? "联系邮箱" : "連絡先")}</span>
            <b>{contactEmail}</b>
          </button>
        )}
        <a
          className="about-page__index-link"
          data-weather-surface="bottom"
          href={indexSiteUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={language === "zh" ? "前往我的索引站（新标签页打开）" : "インデックスサイトへ（新しいタブで開く）"}
        >
          <span>{language === "zh" ? "个人索引" : "インデックス"}</span>
          <b>nav.hknterminal.top</b>
          <ArrowUpRight size={16} weight="thin" aria-hidden="true" />
        </a>
        <a className="text-link text-link--back" data-weather-surface="bottom" href="#/collections"><ArrowLeft size={17} weight="thin" /><span>{language === "zh" ? "返回作品集" : "作品集へ戻る"}</span></a>
      </div>
    </main>
  );
}
