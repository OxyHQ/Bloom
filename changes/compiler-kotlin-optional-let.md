---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `let` of an optional type that a class's `init` assigns compiles on Kotlin; it was written with a `= null`
  default and Gradle refused the assignment (`'val' cannot be reassigned`).
