export function PanelHeading({ eyebrow, title, description, meta, action }) {
  return (
    <header className="studio-panel-heading">
      <div className="studio-panel-heading__main">
        {eyebrow && <span className="studio-panel-heading__eyebrow">{eyebrow}</span>}
        <div className="studio-panel-heading__title-row">
          <h1>{title}</h1>
          {meta && <span className="studio-panel-heading__meta">{meta}</span>}
        </div>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="studio-panel-heading__actions">{action}</div>}
    </header>
  );
}
