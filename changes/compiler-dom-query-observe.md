---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws a view's keyed queries. Each `@Query(key:)`, `@Query(select:)`,
  `@Query var x = spec` and `@PagedQuery` member is the standard library's reader with no
  renderer (`observeKeyedQuery`, `observeSelectedQuery`, `observeQuerySpec`, `observePagedQuery`),
  under the DOM runtime's `$observe`, and read through a getter. It is read again when what its
  arguments read changes, and ends with the view.
- `QueryObservation<S>` and the four `observe…Query` functions in `Bloom`'s Data: a query read
  with no renderer (`state()`, `dispose()`), told to `onChange:` as it changes; `reusing:` reads
  new arguments into an observation and returns it.
