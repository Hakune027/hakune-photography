export function StudioCard({ eyebrow, title, description, action, children, className = "" }) {
  return (
    <section className={`studio-card ${className}`}>
      <header className="studio-card__header">
        <div><span>{eyebrow}</span><h2>{title}</h2>{description && <p>{description}</p>}</div>
        {action}
      </header>
      <div className="studio-card__body">{children}</div>
    </section>
  );
}
