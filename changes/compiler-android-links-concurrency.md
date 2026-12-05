---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom build android` links the standard library's `Concurrency` into an app that names `Task`,
  `TaskGroup`, `AsyncStream` or `sleep(for:)` (before, Gradle failed with `Unresolved reference
  'Task'`), and the Kotlin backend calls a static function of an applied generic type
  (`AsyncStream<Int>.make()`) by its lowered name.
