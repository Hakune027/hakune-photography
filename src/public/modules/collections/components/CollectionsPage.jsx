import { CollectionOverview } from "./CollectionOverview.jsx";

export function CollectionsPage({ collections, photoMap, language, publicNumberMap }) {
  return (
    <main className="collections-page" aria-label={language === "zh" ? "作品集" : "作品集"}>
      <CollectionOverview
        collections={collections}
        photoMap={photoMap}
        language={language}
        publicNumberMap={publicNumberMap}
      />
    </main>
  );
}
