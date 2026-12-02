---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view's method named as a value (`Binding(get: tab, set: go)`) is its function reference,
  `::go`, not a bare `go` kotlinc reads as a call missing its arguments.
