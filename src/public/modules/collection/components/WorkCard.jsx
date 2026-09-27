import { useState } from "react";
import {
  asDateTime,
  isPanoramicPhoto,
  photoIntrinsicSize,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../../photo-utils";
import { DeferredImage, PhotoDisplayDetails } from "../../../shared-components";
import { PhotoSocialQuickActions } from "../../social/index.js";

export function WorkCard({
  work,
  position,
  onOpen,
  onSocialOpen,
  language,
  cardId,
  publicNumber,
  priority = false,
  compact = false,
  className = "",
  maxHeightVh = 62,
}) {
  const [loadedAspectRatio, setLoadedAspectRatio] = useState(null);
  if (!work) return null;
  const displayTitle = publicPhotoTitle(work, language, publicNumber);
  const displayEnglish = publicPhotoEnglishTitle(work);
  const intrinsicSize = photoIntrinsicSize(work);
  const declaredAspectRatio = intrinsicSize.width / intrinsicSize.height;
  const renderedAspectRatio = loadedAspectRatio || declaredAspectRatio;
  const panoramic = isPanoramicPhoto(work) || renderedAspectRatio >= 1.7;
  const titleRepeatsNumber = String(displayTitle).trim() === String(publicNumber).trim();

  return (
    <article
      className={`work-card work-card--${work.shape || "portrait"} work-card--${position}${panoramic ? " work-card--panoramic" : ""}${compact ? " work-card--compact" : ""}${className ? ` ${className}` : ""}`}
      data-photo-id={work.id}
      aria-labelledby={`work-${cardId}`}
      style={{
        "--work-card-max-width": `${Math.max(1, renderedAspectRatio * maxHeightVh)}vh`,
        "--work-card-aspect-ratio": renderedAspectRatio,
      }}
    >
      <button type="button" className="work-card__image reveal" onClick={() => onOpen(work.id)} aria-label={`全屏查看作品 ${publicNumber}：${displayTitle}`}>
        <DeferredImage
          src={work.src}
          alt={work.alt || `${displayTitle}，${work.date}`}
          loading={priority ? "eager" : "lazy"}
          width={intrinsicSize.width}
          height={intrinsicSize.height}
          onLoad={(event) => {
            const ratio = event.currentTarget.naturalWidth / event.currentTarget.naturalHeight;
            if (Number.isFinite(ratio) && ratio > 0 && Math.abs(ratio - renderedAspectRatio) > 0.01) {
              setLoadedAspectRatio(ratio);
            }
          }}
        />
      </button>
      <div className="work-card__meta reveal">
        <span>{publicNumber}</span>
        <div>
          <h4
            id={`work-${cardId}`}
            className={titleRepeatsNumber ? "work-card__title--number-only" : undefined}
            lang={language === "zh" ? "zh-CN" : "ja"}
          >
            {displayTitle}
          </h4>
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
