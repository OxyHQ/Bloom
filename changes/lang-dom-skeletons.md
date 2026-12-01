---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `SkeletonGroup` (a busy group named "Loading", or its `.label`) and
  `Skeleton(shape)`: `circle` and `pill` sized by their frame's height (else width) and always
  round, `box` by its width, height and corner (else 8), `text` a line of the leading around it
  (else 14px). Muted, shimmering with Bloom's keyframes, still under reduced motion; hidden from
  assistive technology. Their stylesheet is kept only on a page that draws one.
- `m$corner` gives a node's own corner handler the value first (a circle keeps its round).
