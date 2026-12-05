---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- A `body` that is only a `for` is B0504 "a `for` alone is not a body", on the loop, with the fix
  `Group { for … }` (no box of its own, nothing when the list is empty), instead of "this body draws
  nothing" with a `Text` for the fix.
