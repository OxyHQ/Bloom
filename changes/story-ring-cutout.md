---
package: '@oxy.so/bloom-language'
bump: minor
section: Breaking
---

- BloomSocial's `StoryAvatar` and `StoryRingButton` lose `gapFill`: a ring's gaps are cut out, not painted. The gradient's middle is cut out round the picture (the 2.5 gap shows what is behind the avatar), the "+" badge and its 2 gap are cut out of the ring and the picture, and `outerGap` is room round the ring inside the avatar's box (`storyRingBox(size, outer:)`), its own element, so the box is the full size on the web too (it was 82 for a 90 box).
