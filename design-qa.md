# Design QA — Dynamic Crop Windows

- Reference source: `.openai/design-references/dynamic-crop-windows.png`
- Implementation screenshot source: `http://127.0.0.1:5173/#/collection/light-city-distance` (temporary `aperture` preview captured in the Codex in-app browser)
- Viewports checked: 1280 × 720 desktop, 390 × 844 mobile

## Rubric

| Criterion | Score | Evidence |
| --- | ---: | --- |
| Composition fidelity | 18/20 | The 12-column desktop layout reproduces the wide lead crop, narrow vertical counterpoint, smaller secondary window and asymmetric whitespace. |
| Visual hierarchy | 19/20 | The lead photograph remains dominant; large catalogue numbers and quiet dates create a clear second level without competing with the images. |
| Typography and metadata | 18/20 | Existing catalogue typography is preserved. Numeric fallback titles are visually hidden in this preset so numbers do not appear twice. |
| Responsive behavior | 19/20 | Tablet uses a stable two-column variation and mobile collapses to one full-width column with no overlap or horizontal overflow. |
| Product fit | 19/20 | The result keeps the warm paper, graphite text, hairlines and restrained vermilion accent while removing physical print-card styling from this preset. |

Total: **93/100**

## Findings resolved during QA

- Increased selector specificity so crop windows fill their reserved frames with `object-fit: cover` instead of leaving blank bands.
- Applied the intended large number scale after the shared related-group metadata rules.
- Removed duplicate visible numeric titles while retaining their accessible heading text.
- Verified the older stack and polaroid presets keep every photo in normal document flow and remove overlap on mobile.

final result: passed
