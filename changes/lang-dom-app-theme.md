---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws an app's own theme. `$theme` (`/dom`) reads the reader's saved
  `{ mode, colorPreset }` before a page mounts: a light or dark mode sets `data-bloom-theme-mode`,
  as Bloom's theme bootstrap does, and another preset links its sheet and waits for it.
- The DOM stylesheet's dark rules also follow Bloom's theme bootstrap (`data-bloom-theme-mode`),
  not only `data-theme` and the system's scheme.
- `scripts/dom/generate.ts` bakes the stylesheet from any preset (`--preset`), from any Bloom
  (`--bloom`). With `--css`, it writes the stylesheet alone, which is what `bloom build web
  --renderer dom` runs for an app's theme.
