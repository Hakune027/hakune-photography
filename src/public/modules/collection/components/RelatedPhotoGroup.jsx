import { relatedPhotoGroupModel } from "../utils/collection-model.js";
import { WorkCard } from "./WorkCard.jsx";

export function RelatedPhotoGroup({
  group,
  groupIndex,
  photoMap,
  exhibit,
  onOpen,
  onSocialOpen,
  language,
  publicNumberMap,
  cardPrefix,
  priority = false,
  className = "",
  maxHeightVh = 62,
  sequenceIndices = null,
}) {
  const model = relatedPhotoGroupModel(group, exhibit, photoMap);
  if (model.photoIds.length < 2) return null;

  return (
    <aside className={`related-photo-group related-photo-group--${model.layout}${className ? ` ${className}` : ""}`} aria-label={language === "zh" ? `关联影像组 ${groupIndex + 1}` : `関連写真セット ${groupIndex + 1}`}>
      {model.layout === "scroll" && (
        <p className="related-photo-group__hint">
          {language === "zh" ? "横向浏览 · 左右滑动查看下一张" : "横にスクロールして次の写真へ"}
        </p>
      )}
      <div
        className="related-photo-group__grid"
        tabIndex={model.layout === "scroll" ? 0 : undefined}
        role={model.layout === "scroll" ? "region" : undefined}
        aria-label={model.layout === "scroll" ? (language === "zh" ? "长卷影像，使用左右方向键浏览" : "写真の巻物、左右の矢印キーで閲覧") : undefined}
      >
        {model.photoIds.map((photoId, index) => (
          <WorkCard
            work={photoMap.get(photoId)}
            position={index + 1}
            onOpen={sequenceIndices ? (id) => onOpen(id, sequenceIndices[index]) : onOpen}
            onSocialOpen={onSocialOpen}
            language={language}
            publicNumber={publicNumberMap.get(photoId) || String((model.positions.get(photoId) ?? index) + 1).padStart(2, "0")}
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
