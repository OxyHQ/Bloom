---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android `.allowsHitTesting(false)` lets touches through to what is behind the view and to its parent's gestures, as SwiftUI's and
  the DOM's `pointer-events: none`: it consumed every touch on its way down, so a full-size view that took none (a story's drawing over
  the editor's canvas) blocked every view under it and its parent's drags. A child with presses of its own still takes them.
- BloomSocial's emoji slider sticker takes a drag on its track only where the reader can slide it, so on an editor's canvas the canvas
  moves the sticker.
