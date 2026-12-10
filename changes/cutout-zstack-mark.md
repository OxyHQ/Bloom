---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- A ZStack holding a `.cutout` is marked by the runtime (`.bl-holds-cutout`, `marks.ts`) instead of the stylesheet asking `.bl-z:has(.bl-cutout)`: a `:has()` on a ZStack restyles it on every change below it, which the stylesheet's rule against it (`marks.test.ts`) forbids. Its layers keep their written order as before.
