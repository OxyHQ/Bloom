---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `.opacity(0.5)` is still refused, since every value is a token, but now carries a fix-it to the rung it equals: `"half"`; `0.4` becomes `"40"` and `0.125` becomes `"12.5"`. A fraction with no rung (`0.55`) keeps the plain help line.
