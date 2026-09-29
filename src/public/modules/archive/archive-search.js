function normalizedSearchText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase();
}

function normalizedSearchNumber(value) {
  const raw = normalizedSearchText(value);
  return /^\d+$/.test(raw) ? raw.replace(/^0+(?=\d)/, "") : "";
}

export function archivePhotoMatchesQuery(photo, publicNumber, input) {
  const query = normalizedSearchText(input);
  if (!query) return true;

  // Numeric searches are photo-index lookups and always require an exact match.
  // Leading zeroes are ignored so 0113 still resolves index 113, while 13 does not.
  const queryNumber = normalizedSearchNumber(query);
  if (queryNumber) {
    return normalizedSearchNumber(publicNumber) === queryNumber;
  }

  // Text searches are intentionally fuzzy: every whitespace-separated term must
  // occur somewhere in the multilingual public metadata.
  const searchableValues = [
    photo?.ja,
    photo?.zh,
    photo?.en,
    photo?.descriptionJa,
    photo?.descriptionZh,
    photo?.descriptionEn,
    photo?.locationJa,
    photo?.locationZh,
    photo?.locationEn,
    photo?.date,
    photo?.capturedAt,
    photo?.camera,
    ...(photo?.tags || []),
  ].map(normalizedSearchText).filter(Boolean);

  const searchableText = searchableValues.join(" ");
  return query.split(/\s+/).every((term) => searchableText.includes(term));
}
