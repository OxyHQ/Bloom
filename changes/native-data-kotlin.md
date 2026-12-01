---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: the standard library's Data.kt gets closer to compiling (lang-data-kotlin-1's list).
  `--std Data` now brings the modules Data uses (Time for `Duration`, JSON for `JSONValue`,
  Concurrency for `TaskSignal`, Core). A generic typealias keeps its type parameters
  (`typealias ModelHandle<T> = Any?`). A class's `static let` is the top-level value its readers
  call (`QueryCache__shared`), no longer an instance property that recursed.
