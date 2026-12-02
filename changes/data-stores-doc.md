---
package: '@oxy.so/bloom-data'
bump: patch
section: Documented
---

- [Bloom stores](../docs/bloom-data-stores.mdx): where shared state lives when `.bloom`, TS and
  Android all read it. Server data is a keyed query (one cache with TanStack through
  `connectQueryClient`), app state is an `@Observable` store with `static let shared`, and a
  zustand store becomes a TS facade over it.
