---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- A story's stickers are drawn at their author's pinched size and a styled text at its size (`StoryOverlay.scale`, scaled by the
  card's width over 360 in the viewer and in `StoryPreview`), and a print develops when the phone is shaken (`.onShake`) as well
  as on a press held; its hint says "Shake to reveal" on Android and iOS, "Press and hold to reveal" on the web.
