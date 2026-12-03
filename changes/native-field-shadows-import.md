---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a class's field named like a function the file imports is the field in the class's
  methods. `settled[key] = v`, beside another module's `settled(_:)`, emitted
  `::settled = ::settled + (key to v)` (a function reference); it is now
  `settled = settled + (key to v)`.
