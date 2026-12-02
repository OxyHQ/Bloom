---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a trailing closure now fills the first parameter not given that takes a function. Before,
  it filled the first labelled one, so `@Query(key:)`'s fetch was passed as
  `useKeyedQuery(…, enabled = { … })`. A call of another file's `init` (the standard library's
  `QuerySpec(key:, staleTime:) { … }`) now names its arguments after a skipped default, instead of
  passing them by position. BloomData's keyed queries emit Kotlin that type-checks.
