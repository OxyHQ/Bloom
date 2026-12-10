---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A story's drawing lies where it was drawn: it fills the card as the viewer measures it (`StoryOverlayContent.frameHeight`, not
  the width's 9:16), and its strokes are drawn into a square with the frame in its top-leading corner, not centred in one (on the
  Pixel every stroke sat 39 % of the width to the right and too high).
