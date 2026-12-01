---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A closure as a branch of a condition (`onLane: ok ? { go("/a") } : none`) is a lambda on Kotlin,
  in parentheses after `if (ok)`, fitted to the parameter it fills; it was the `if`'s block, whose
  value is `Unit`, so kotlinc rejected the call.
