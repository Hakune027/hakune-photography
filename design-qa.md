# Design QA Notes

The older 18-photo prototype screenshots and measurements are historical references only. The current project contains a larger, editor-managed archive and separate hash-routed collection pages.

## Current fidelity requirements

- Preserve the existing warm-white, graphite, hairline, and vermilion visual system.
- Preserve the current navigation, collection overview, archive controls, chapter index, cover brackets, ambient geometry, page transition, reveal motion, hover motion, and lightbox.
- Keep public photo numbers separate from Studio internal IDs.
- Keep Simplified Chinese as the default visitor language and Japanese as the persisted alternative.
- Respect `prefers-reduced-motion`.
- Do not introduce card shadows, rounded product UI, glass panels, or dense masonry layouts.

## Current regression checklist

Before visual changes are delivered, verify at minimum:

1. `#/collections`, `#/archive`, `#/about`, and every published `#/collection/<id>` route open at the correct scroll position.
2. Collection cover images retain their two corner brackets and current hover transition.
3. Chapter index links land on the selected chapter without a second correction jump.
4. Images remain visible if reveal observers or image decoding are delayed.
5. Archive sort and density controls preserve public numbering and card alignment.
6. The lightbox opens, navigates, zooms by wheel, drags while zoomed, and resets correctly.
7. Studio preview matches the saved public page for desktop and mobile widths.
8. Reduced-motion mode removes nonessential motion without hiding content.

## Automated checks

Run:

```bash
npm run test:content
npm run build
npm run test:sites
```

Automated tests validate content references and packaging, but they do not replace browser-based visual regression checks.
