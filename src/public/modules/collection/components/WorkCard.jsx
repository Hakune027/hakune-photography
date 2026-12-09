import {
  asDateTime,
  photoFeatureId,
  photoIntrinsicSize,
  publicPhotoEnglishTitle,
  publicPhotoTitle,
} from "../../../photo-utils";
import { DeferredImage, PhotoDisplayDetails } from "../../shared/index.js";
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
  if (!work) return null;
  const displayTitle = publicPhotoTitle(work, language, publicNumber);
  const displayEnglish = publicPhotoEnglishTitle(work);
  const intrinsicSize = photoIntrinsicSize(work);
  const renderedAspectRatio = intrinsicSize.width / intrinsicSize.height;
  const titleRepeatsNumber = String(displayTitle).trim() === String(publicNumber).trim();

  return (
    <article
      className={`work-card work-card--${work.shape || "portrait"} work-card--${position}${compact ? " work-card--compact" : ""}${className ? ` ${className}` : ""}`}
      data-photo-id={work.id}
      data-photo-feature-id={photoFeatureId(work)}
      aria-labelledby={`work-${cardId}`}
      style={{
        "--work-card-max-width": `${Math.max(1, renderedAspectRatio * maxHeightVh)}vh`,
        "--work-card-aspect-ratio": renderedAspectRatio,
      }}
    >
      <button type="button" className="work-card__image reveal" data-weather-surface onClick={() => onOpen(work.id)} aria-label={language === "ja" ? `作品 ${publicNumber} を全画面で表示：${displayTitle}` : `全屏查看作品 ${publicNumber}：${displayTitle}`}>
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
