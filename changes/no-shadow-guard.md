---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- A test fails when any rule of the runtime's stylesheet, the theme's tokens included, draws a shadow (a `box-shadow` layer with a blur or an
  offset other than a one-pixel hairline, or `filter: drop-shadow`): rings, focus rings and hairlines pass, and the list of exceptions is empty
  (ADR 0015, the owner's call).
