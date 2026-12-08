---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- The web has a data layer again: `@Model` stores, sources, `Mutation`, `Realtime`, `QueryCache` and the DOM's keyed query
  observations (`observeKeyedQuery`, `observePagedQuery`) run on the standard library's own TypeScript (`stdlib/Bloom/data`,
  the React-free part of the deleted `@oxy.so/bloom-data`), which `models.ts` imported and no install provided. The React
  hooks a web view cannot run (`@Query` of a model, record or source) throw a clear error instead of failing to load. The
  data conformance runner (`test/data-conformance.test.ts`, against the Kotlin runtime's scenarios) and the persisted index
  test run again.
