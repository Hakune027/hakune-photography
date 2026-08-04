# Hakune Photography — Current Project Constraints

## Preserve the current product

- Do not change the current public layout, typography, line system, motion timing, hover behavior, responsive breakpoints, or Studio workflow unless the user explicitly requests a visual or interaction change.
- The active visual direction is a restrained Japanese exhibition catalogue: warm white paper, graphite typography, sparse hairlines, asymmetric whitespace, and a small vermilion accent.
- Keep the current cover brackets, ambient edge geometry, route transition, chapter index, image reveal behavior, archive density controls, and full-screen viewer.
- Motion must remain quiet and respect `prefers-reduced-motion`.

## Content and routes

- `content/site.json` is the single source of truth for site copy, theme tokens, photos, public ordering, categories, covers, chapters, and photo placement.
- Public routes are hash routes: `#/collections`, `#/archive`, `#/about`, and `#/collection/<collection-id>`.
- Public photo numbers are derived from published collection order and are separate from internal photo IDs.
- Default visitor language is Simplified Chinese. Japanese is selectable and persisted locally. English remains secondary metadata.
- The hierarchy is generic: 分类 → 章节/展示区块 → 照片. Do not hard-code a geographic taxonomy.

## Studio

- `/studio` is development-only and writes through local Vite middleware.
- Studio supports website settings, category settings, chapter composition, photo import, metadata inspection, multilingual copy, preview, undo/redo, and explicit save.
- There is no AI naming or translation feature. Do not restore Gemini, Translator, API-key UI, or related endpoints unless explicitly requested.
- New images are converted in the browser and stored under `public/photos/studio/`; thumbnails are stored under `public/photos/studio/thumbs/`.
- Deleting a photo record removes references from content but must never delete image files from disk.
- A save writes `content/site.json`; successful uploads that precede a later failed upload must remain represented in the draft rather than becoming orphan files.

## Data integrity

- Keep photo IDs, collection IDs, and chapter IDs unique.
- Every cover, collection photo reference, and chapter work reference must resolve to an existing photo.
- `collection.photoIds` is derived from the cover and chapter work lists.
- Removed legacy fields `slug` and `groupBy` must not be reintroduced.
- Studio saves must use the shared validation in `src/content-model.js` and atomic file replacement.

## Build and handoff

Keep these deployment files intact unless the deployment architecture changes:

- `.openai/hosting.json`
- `worker/index.js`
- `scripts/prepare-sites-build.mjs`
- `tests/sites-worker.test.mjs`

Before delivery, run:

```bash
npm run test:content
npm run build
npm run test:sites
```

The build should produce:

- `dist/client/index.html`
- `dist/server/index.js`
- `dist/.openai/hosting.json`
