---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An enum declared `Comparable` is ordered by its cases in the module's other files too:
  `sorted()`, `min()`, `max()` and `<` of it there reported "`Priority` is not `Comparable`".
