---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- `.pressScale()` alone is drawn by the core renderer (`motion/press-scale.tsx`), with no motion
  layer: it is no longer a modifier of the `motion` family, so a page whose only motion is a
  button's press (Mention's FeedHeader) loads none of `/motion`'s nodes, text rolls or gestures.
  With anything that plays beside it, it is `/motion`'s `PressMotionNode` as before.
