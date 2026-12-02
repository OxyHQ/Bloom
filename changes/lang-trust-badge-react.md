---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TrustBadge(score)` (`@oxy.so/bloom-language/media`): Bloom's `TrustBadge`, the reputation
  check-seal beside a person's name, at a score from 0 to 100 (0 draws nothing; the theme's grey
  at 1 blending to the verified blue at 100), with `.size(xs | sm | md | lg)`. `.onPress()` makes it
  a button and `.label()` replaces its "Trust level N of 100" name. The React path only: the DOM
  renderer's stays on its chain (#1410), Kotlin's on #1415.
