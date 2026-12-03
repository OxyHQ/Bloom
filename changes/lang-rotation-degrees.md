---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.rotation(degrees)`: a turn computed as the view renders (a number of degrees), beside the
  rotation tokens and a `MotionValue`; a variant's too. It is what a `.bloom` file's
  `.rotationEffect(.degrees(angle))` compiles to.
- The DOM runtime draws `.rotation` (CSS's `rotate`, a token's degrees or a number) and
  `.anchor` (`transform-origin`), as React's transform does.
