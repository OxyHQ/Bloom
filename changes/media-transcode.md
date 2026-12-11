---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `MediaRender.transcode(_:maxShortSide:bitrate:onProgress:)` (standard library): a picked video encoded again for an upload (an
  app's upload quality), its short side scaled down to at most `maxShortSide` (never up, its aspect kept, its sides even) and at about
  `bitrate` bits a second, its sound kept. Android exports it with Media3's Transformer (H.264 and AAC in an MP4, a `Presentation`
  sizing it only when it shrinks); the web plays it once into a canvas of its new size and records it with `MediaRecorder` at that
  bitrate (an MP4 where the browser records one, else a WebM), so it takes as long as the video lasts. None where the platform
  cannot encode it (iOS for now), and the caller sends the original.
