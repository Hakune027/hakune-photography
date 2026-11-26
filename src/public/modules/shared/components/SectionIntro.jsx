import { LoupeTitle } from "./LoupeTitle.jsx";

export function SectionIntro({ label, title, english, description }) {
  return (
    <header className="section-intro reveal">
      <p className="section-label">{label}</p>
      <LoupeTitle as="h2" lines={title} subtitle={english} subtitleTag="span" />
      {description && <p>{description}</p>}
    </header>
  );
}
