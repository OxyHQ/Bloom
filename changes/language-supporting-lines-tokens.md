---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The spec names `.supportingLines`' tokens (`supportingLines`: `adaptive`) and, in its new
  `numbers` table, the parameters that take a whole number written out besides their tokens, so
  the compiler checks `.supportingLines(.adaptive)` and `.supportingLines(2)` alike.
