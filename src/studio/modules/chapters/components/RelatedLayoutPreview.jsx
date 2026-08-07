export function RelatedLayoutPreview({ layout }) {
  return (
    <span className={`studio-related-layout-preview studio-related-layout-preview--${layout}`} aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => <i key={index} />)}
    </span>
  );
}


