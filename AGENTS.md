# Hakune Photography — Current Project Constraints

## Preserve the current product

- Do not change the current public layout, typography, line system, motion timing, hover behavior, responsive breakpoints, or Studio workflow unless the user explicitly requests a visual or interaction change.
- The active visual direction is a restrained Japanese exhibition catalogue: warm white paper, graphite typography, sparse hairlines, asymmetric whitespace, and a small vermilion accent.
- Keep the current cover brackets, ambient background geometry, route transition, chapter index, image reveal / drafting-placeholder behavior, archive density controls, full-screen lightbox, and lightbox social interactions.
- Motion must remain quiet and respect `prefers-reduced-motion`.

## Content and routes

- `content/site.json` is the single source of truth for site copy, theme tokens, photos, collections, covers, chapters, related-photo groups, public ordering, and photo placement.
- Public routes are hash routes: `#/`, `#/collections`, `#/archive`, `#/about`, and `#/collection/<collection-id>`.
- In the data model, a public 分类 / 作品集 is a `collection`; its chapters are stored in `collection.exhibits`. Do not introduce a separate category-ownership layer.
- Photos live in one global library. Any chapter may use any photo; photos do not need to belong to a category before they can be placed in a chapter.
- Public photo numbers are derived from the currently visible published collections and are separate from internal photo IDs.
- Default visitor language is Simplified Chinese. Japanese is selectable and persisted locally. English remains secondary metadata.

## Studio

- `/studio` is development-only. Its write API is provided by local Vite middleware and accepts loopback requests only; the production build must not expose Studio as a public CMS.
- Studio supports website settings, collection settings, chapter composition, related-photo layouts, the global photo library, photo import, metadata inspection, cover presets, multilingual copy, preview, undo/redo, social administration, and explicit save.
- Studio does not auto-save. Do not reintroduce automatic saving unless explicitly requested.
- There is no AI naming or translation feature. Do not restore Gemini, Translator, API-key UI, or related endpoints unless explicitly requested.
- New images are processed in the browser, uploaded as WebP files, and stored under `public/photos/studio/`; thumbnails are stored under `public/photos/studio/thumbs/`.
- Deleting a photo record removes it from the global library and all collection/chapter references, but must never delete the image files from disk.
- A save writes `content/site.json`. Successful uploads must be added to the current draft even if another file in the same import batch fails, so successfully written files do not become orphaned from the draft.

## Data integrity

- Photo IDs and collection IDs must be globally unique.
- Chapter / exhibit IDs must be unique within their collection. Related-photo group IDs must be unique within their chapter.
- Every cover, collection photo reference, chapter work reference, and related-photo-group reference must resolve to an existing photo in the appropriate chapter / collection structure.
- `collection.photoIds` is derived from the cover and chapter work lists; do not maintain a separate manual ownership list.
- Removed legacy fields `slug` and `groupBy` must not be reintroduced.
- Studio saves must use the shared validation in `src/content-model.js` and atomic file replacement.

## Frontend, backend, and deployment boundaries

- The photography site and the social backend are separate systems: site content lives in `content/site.json` and static photo assets; likes/comments and notification queues live in Cloudflare D1 through `social-worker/`.
- The current public photography site is deployed as a static frontend on EdgeOne. The normal frontend build is `npm run build:web`, producing `dist/client/`.
- `worker/index.js`, `scripts/prepare-sites-build.mjs`, and `tests/sites-worker.test.mjs` belong to the optional Sites-compatible packaging path. Do not treat that path as the active EdgeOne deployment requirement, and do not require `.openai/hosting.json` for ordinary EdgeOne frontend delivery.
- `social-worker/` is deployed separately and must not be bundled into the public frontend.

## Verification and handoff

Before delivering code changes, run the checks relevant to the touched area. For a general project-wide change, prefer:

```bash
npm run test
npm run build:web
```

For changes limited to a specific subsystem, at minimum run its corresponding test command (for example `test:content`, `test:social`, `test:modules`, or `test:structure`) plus any build needed by that subsystem.

The active frontend build should produce:

- `dist/client/index.html`
- the corresponding Vite assets under `dist/client/assets/`
