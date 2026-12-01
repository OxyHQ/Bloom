---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Four Kotlin emitter bugs found by oxy's sign-in checks (`OxyAccountUIChecks`), which now print the
  TypeScript backend's 74 lines on the JVM: `do { }` with no `catch` is a scope (it was a `try` with
  none, which Kotlin rejects); a `var` that shares its name with a function of the program or the
  standard library (`var digits` beside `digits(_:)`) is the local when assigned and in `+=`, not a
  function reference; a class's `static let` is hoisted under the class's name as a struct's is,
  which is how its uses were already written; and `var x` beside `func setX(_:)` (or `getX()`) gives
  the accessor another JVM name instead of clashing with the method.
