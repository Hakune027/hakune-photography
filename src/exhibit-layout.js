const editorLayouts = new Set(["auto", "editorial", "grid", "sequence"]);
const relatedLayouts = new Set([
  "auto",
  "pair",
  "trio",
  "grid",
  "stack",
  "polaroid",
  "filmstrip",
  "contact",
  "editorial",
  "hero",
  "stagger",
]);

export function getStudioExhibitType(type) {
  return editorLayouts.has(type) ? type : "auto";
}

export function resolveExhibitLayout(exhibit) {
  const selected = getStudioExhibitType(exhibit?.type);
  if (selected !== "auto") return selected;

  const count = exhibit?.works?.length || 0;
  if (count <= 1) return "focus";
  if (count === 2) return "pair";
  if (count === 3) return "trio";
  return "editorial";
}

export function getStudioRelatedGroupLayout(layout) {
  return relatedLayouts.has(layout) ? layout : "auto";
}

export function resolveRelatedGroupLayout(group) {
  const selected = getStudioRelatedGroupLayout(group?.layout);
  if (selected !== "auto") return selected;

  const count = group?.photoIds?.length || 0;
  if (count <= 2) return "pair";
  if (count === 3) return "trio";
  return "grid";
}
