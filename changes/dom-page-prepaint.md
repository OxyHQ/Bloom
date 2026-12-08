---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- DOM: no flash of the wrong theme at load, and the browser's chrome follows the page. The app root view's own colour (`.colorPreset`, `.seed`,
  `.colorScope`, never a screen's claim) is saved in `localStorage` (`bloom.page-theme`: the page's background and text in both schemes); the entry
  `<head>` of `bloom build web` and `bloom dev web` paints it as `#bloom-prepaint`, after the stylesheet, before any script runs, and the runtime removes it
  when the app's first frame is drawn. An app that names no colour for the page forgets what an older version saved. The page also writes
  `<meta name="theme-color">` (one per system scheme with a `media` query, so a system switch follows with no script; one for a scheme the app chose),
  as Bloom's React host does. The first visit of a browser still shows the stylesheet's default until the app runs (see ADR 0011).
