import { localizedPhotoDescription, photoDescriptionLayout, photoParameterItems } from "../../../photo-utils";

export function PhotoDisplayDetails({ photo, language, compact = false }) {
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
