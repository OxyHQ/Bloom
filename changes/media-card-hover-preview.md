---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Video(…).hoverPreview(delay)`: a card's preview on the web. Once a pointer has rested on it for `delay` ms it plays, muted and at its
  HLS playlist's lightest rendition, and leaving stops it and takes it back to its start (its decoder and download let go). Nothing of it
  is drawn until its first frame is on screen, so the picture under it stays until the video moves. The stylesheet leaves it out for a
  device that cannot hover, reduced motion and reduced data; a finger and Save-Data never start it; the pool's one decoder keeps one
  preview playing at a time. Kept on Android and iOS.
- BloomUI `MediaCard` previews on the web too: a pointer resting on its picture plays its `previewURL` over it (`hoverPreview`), as a TV's
  focus does, so every media tile previews through the one card.
