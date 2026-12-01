---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a string's or a list's own members read through an optional chain (`name?.isEmpty`,
  `tags?.first`) are written as on the value itself (`name?.isEmpty()`), not as a property kotlinc
  rejects.
