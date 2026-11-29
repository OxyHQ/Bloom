---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A class's stored property written without a type takes its default's type, whatever the default
  (`var items = seed()`, `var title = "a".uppercased()`), as a struct's does; it was B0101 unless
  the default was a literal or an initializer.
