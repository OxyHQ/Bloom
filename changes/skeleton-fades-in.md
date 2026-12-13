---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `Skeleton` and `SkeletonGroup` fade in as they first appear, on the `fade` motion (160 ms, in-out quad), on Android, the web and
  iOS: only their opacity moves (the web fades the fill in, so the pulse keeps the opacity), their layout is whole from the first
  frame, and with the system's animations off (`ValueAnimator.areAnimatorsEnabled()`, `prefers-reduced-motion`, Reduce Motion) they
  are there at once. A group fades in as one.
