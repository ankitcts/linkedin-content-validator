# Extension icons

**Status: required — `npm run preflight` fails until all four files exist.**

Drop these four PNGs in this directory. The manifest already references them, so
no code change is needed once they're here.

| File | Size | Where Chrome shows it |
|---|---|---|
| `icon16.png` | 16×16 | Toolbar (favicon size) |
| `icon32.png` | 32×32 | Windows / retina toolbar |
| `icon48.png` | 48×48 | `chrome://extensions` management page |
| `icon128.png` | 128×128 | Installation dialog **and the Web Store listing** |

Preflight verifies each file exists, is a valid PNG, and has *exactly* the
dimensions above — a 127×128 icon is a real and commonly missed rejection cause.

## Design notes

The card's own mark is a **shield** (see `shieldIcon()` in `src/content/card.js`),
so a shield reads as consistent with the in-feed UI. Practical constraints:

- Square canvas, centred mark, roughly 10% padding so it isn't clipped when
  Chrome rounds the corners.
- Transparent background works in both light and dark toolbars; a solid-fill
  background is safer if the mark is thin.
- At 16×16 fine detail disappears entirely — design the 16px version separately
  as a simplified silhouette rather than downscaling the 128px art.
- Avoid text in the icon; it is illegible at every size Chrome uses.

## Verifying

```bash
npm run preflight
```

Passing output confirms all four are present and correctly sized.
