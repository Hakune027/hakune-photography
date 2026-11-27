export function StudioCard({ eyebrow, title, description, action, children, className = "" }) {
  return (
    <section className={`studio-card ${className}`.trim()}>
      {(title || action) && (
        <header className="studio-card__header">
          <div className="studio-card__heading">
            {eyebrow && <span className="studio-card__eyebrow">{eyebrow}</span>}
            {title && <h2>{title}</h2>}
            {description && <p>{description}</p>}
          </div>
          {action && <div className="studio-card__action">{action}</div>}
        </header>
      )}
      <div className="studio-card__body">{children}</div>
    </section>
  );
}
