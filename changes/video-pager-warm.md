---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- On the DOM a paging list (`.scrollTargetBehavior(.paging)`, Clips' reels) keeps the videos of the front page and the page on each
  side ready, as Android's pager does: while a paging list shows videos the pool decodes up to three (`VIDEO_PAGER_DECODERS`), a
  video near the front takes a free decoder (never another's) and loads its source paused (`preload="auto"`, hls.js ten seconds
  ahead), and a swipe to it starts the element already loaded; a page two away gives its decoder up, keeping its position. A
  player that starts takes its decoder first from one neither playing nor warm. The list tells any view marked `data-bl-warm` (its
  `$warm`) when its page comes near the front or leaves it; one observer finds the front for that and `.scrollPosition(id:)`.
