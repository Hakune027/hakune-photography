export function SectionIntro({ label, title, english, description, mascot = null }) {
  return (
    <header className="section-intro reveal" data-weather-surface="bottom">
      {mascot}
      <p className="section-label">{label}</p>
      <div>
        <h2>{title}</h2>
        {english && <span>{english}</span>}
      </div>
      {description && <p>{description}</p>}
    </header>
  );
}
