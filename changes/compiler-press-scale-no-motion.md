---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- A module whose only motion modifier is `.pressScale()` no longer imports
  `@oxy.so/bloom-language/motion` (the spec's `modifierFamilies`): the core renderer draws a press
  alone.
