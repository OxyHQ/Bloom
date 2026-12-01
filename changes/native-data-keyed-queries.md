---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend's data layer, the first half of Data.bloom's runtime: `QueryCache` and the
  keyed and paged readers of `@Query(key:)` and `@PagedQuery` (`so.oxy.bloom.data`, a port of
  `@oxy.so/bloom-data`'s query layer), and the `query…` externs of `extern module "./models"`
  (`std/DataExterns.kt`), written for a program that compiles `--std Data`. Fetches are coroutines
  (cancelled with their `TaskSignal` when the last reader leaves, on `cancel` and when a refetch
  supersedes them) and every rule is the TypeScript runtime's: one fetch per key, `staleTime`,
  retry with backoff, `gcTime`, refetch on focus and on an interval, `keepsPrevious` and
  `placeholder`, `invalidate`'s scopes, optimistic writes rolled back, structural sharing.
- A conformance suite for the two runtimes: each `crates/native/tests/data/*.scenario` runs on
  `@oxy.so/bloom-data` (`test/data-conformance.test.ts`) and on the JVM
  (`scripts/data-conformance.sh`, run by `jvm-programs.sh` in CI), and both must print its `.out`.
