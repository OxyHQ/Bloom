---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a video's poster shows only until the view has drawn its media's first frame, never again after it. The pool taking its
  decoder away (a screen pushed over Clips, another reel that plays, the feed's video handed to its page and back) put the poster back
  over a TextureView that still held the last frame, so every reel flashed its poster on the way back; the view now keeps that frame
  until the decoder draws again (`VideoFirstFrame`, held on the JVM by `scripts/video-first-frame-conformance.sh`).
