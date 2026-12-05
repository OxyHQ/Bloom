---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A glass `Button(...).shape(.circle)` with a `.frame(width:, height:)` bigger than its size's rung (a 56 or a 64 on `lg`, a `Menu` trigger too) is a circle on Kotlin: its radius is a capsule of the box it is given, not half of the rung's height (it drew a rounded square, up to 16 px off the circle at 64). On the DOM a glass button asking for `xl` keeps it (it was the input's size).
