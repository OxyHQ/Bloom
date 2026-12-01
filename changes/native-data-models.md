---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend's data layer, the second half of Data.bloom's runtime: `@Model` stores
  (records by key, their index in insertion order, read back from the durable copy before a
  launch's first change), `Source` pages read by cursor, `Mutation.make`'s actions (an optimistic
  layer kept over the server's copy, committed or rolled back, waiting for the network while
  offline) and `Realtime` events applied once per frame, as `@oxy.so/bloom-data` does
  (`so.oxy.bloom.data`, and the `model…`, `source…`, `action…` and `realtimeListen` externs). The
  durable copy is a `Persister`; a struct record is kept in memory until its `Codable` coder reaches
  the store.
- The data conformance suite runs `test/stdlib-models.test.ts`'s and
  `test/stdlib-models-persist.test.ts`'s cases, sources and realtime on both runtimes.
