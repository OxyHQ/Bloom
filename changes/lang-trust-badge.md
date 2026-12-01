---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TrustBadge(score)` (`@oxy.so/bloom-language/media`): Bloom's `TrustBadge`, the reputation
  check-seal beside a person's name, at a score from 0 to 100 (0 draws nothing; the theme's grey
  at 1 blending to the verified blue at 100), with `.size(xs | sm | md | lg)`. `.onPress()` makes it
  a button and `.label()` replaces its "Trust level N of 100" name.
- The DOM runtime's `TrustBadge(score)`, the same seal without React: Bloom's colour at every score
  in both modes, its sizes, its name, and a press that keeps its tap from the row around it. Its
  stylesheet is kept only on a page that draws one.
