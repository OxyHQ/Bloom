---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, a closure or function with fewer parameters than the function type it is passed as compiles, as on TypeScript: the lambda takes the rest as `_` (`h { a, b in a }` for a four-parameter callback), and a function value is called from a lambda that takes them all (`h(two)`).
