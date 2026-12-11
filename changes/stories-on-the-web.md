---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Stories are made on the web too: BloomSocial's `STORY_CREATION` holds there (the reader's own tile carries the "+"), and
  `MediaRender` draws on the web what a browser can: `probe` reads a picture's or a video's first frame (size, top and foot colours,
  a still) and `compose` bakes a picture on a canvas (`OffscreenCanvas` where there is one) with the same placement and colour matrix
  as Android's, written as a JPEG `blob:` URL. `SnapshotView` records nothing there, and a video, a boomerang and a join give none.
