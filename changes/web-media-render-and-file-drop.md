---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `MediaRender` keeps its whole contract on the web: `ViewSnapshot.image` draws a `SnapshotView`'s content as the page does (each
  element with its computed style, its pictures, canvases and video frames inlined and the page's fonts embedded, in an SVG
  `foreignObject` drawn on a canvas), and `compose` bakes a video too, played once into a canvas (ground, the video placed and filtered,
  the overlay) and recorded with its sound by `MediaRecorder`, an MP4 where the browser records one, else a WebM.
- `FileDrop(onDrop:) { content }` (standard library): files dragged from the desktop and dropped onto the content, each a
  `PickedDocument` (its `blob:` URL, name, size and type) on the web; Android and iOS draw the content as it is.
