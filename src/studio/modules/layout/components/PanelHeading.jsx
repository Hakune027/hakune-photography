export function PanelHeading({ eyebrow, title, description, action }) {
  return (
    <header className="studio-panel-heading">
      <div><span>{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
      {action}
    </header>
  );
}
