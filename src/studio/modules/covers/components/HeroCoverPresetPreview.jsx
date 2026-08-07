export function HeroCoverPresetPreview({ preset, src }) {
  return (
    <span className={`studio-hero-preset-preview studio-hero-preset-preview--${preset}`} aria-hidden="true">
      <i className="studio-hero-preset-preview__copy"><b /><b /><em /></i>
      <i className="studio-hero-preset-preview__image">{src && <img src={src} alt="" />}</i>
      <i className="studio-hero-preset-preview__meta"><b /><b /><b /></i>
    </span>
  );
}
