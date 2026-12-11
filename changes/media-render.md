---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `MediaRender` (standard library): pictures and videos made on the device from what an app draws, as a story or a reel editor
  makes them. `SnapshotView(snapshot:)` records its content's drawing and `ViewSnapshot.image(width:height:)` replays it as a PNG of
  that size (words and paths drawn sharp at it; Compose's `GraphicsLayer` on Android). `Filtered(matrix:)` draws its content through
  a `ColorMatrix` on the GPU (a layer whose paint carries the matrix on Android, a video's picture too; an SVG `feColorMatrix` on the web), with
  `saturation`, `brightness`, `contrast`, `channels`, `warmth`, `sepia`, `then` and `mixed` to build one. `Placed(layout:)` moves,
  sizes and turns its content as a `MediaLayout` says, the same placement `MediaRender.compose` bakes: the ground's gradient, the
  picture or video placed and filtered, and an overlay PNG over it, written as a JPEG (Android's `Canvas`) or an H.264 MP4 encoded
  on the device by Media3's Transformer with one GL pass, its sound kept. `MediaRender.boomerang` makes a short video play forwards
  and backwards (its frames decoded and encoded again with `MediaCodec`), `MediaRender.join` plays clips one after another, each cut
  and at its own speed, and `MediaRender.probe` reads a picture's or a video's size, the colours of its top and its foot and a still.
  Android links Media3's transformer and effect only in an app that uses the module; the web draws the views and makes no file.
