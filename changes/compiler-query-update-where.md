---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `QueryCache.shared.update(where:) { (value: T) in … }` (Data.bloom): changes every cached key the
  predicate takes that holds a value, such as each copy of a profile under its several keys. `none`
  from the change leaves that key alone, a paged key is skipped, and the predicate must pick keys
  of one type. In a `Mutation`'s `optimistic:`, a throw restores every key it changed. It works on
  TypeScript and on Kotlin, and a shared data-conformance scenario (`update-where`) holds both to
  the same output.
