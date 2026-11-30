---
package: '@oxy.so/bloom-data'
bump: minor
section: Added
---

- Keyed queries: `QueryCache` (`queryCache`, the app's one) holds values by key, one fetch per key,
  fresh for `staleTime`, retried with backoff, cancelled when the key's last reader leaves,
  garbage-collected after `gcTime`, with structural sharing, optimistic records and rollback, and
  invalidation by prefix, exact key or predicate. `useKeyedQuery` and `usePagedQuery` read it in
  React; `install(client)` mirrors it with a react-query client during a port. It is the runtime
  of the Bloom language's `@Query(key:)`, `@PagedQuery`, `Mutation` and `QueryCache`.
- `KeyedQueryObserver` and `PagedQueryObserver`: the keyed-query readers with no renderer, which
  `useKeyedQuery`/`usePagedQuery` wrap for React and the DOM renderer binds to signals
  (`setOptions`, `sync`, `subscribe`, `view`, `dispose`), so both keep one set of semantics.
