---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Keyed queries, Bloom's own on every backend (no TanStack Query): `@Query(key: […], …) var x: T =
  { signal in … }` in a view reads a server value by key into a `QueryState<T>` (`value`,
  `isLoading`, `isStale`, `updatedAt`, `isFetching`, `isRefetching`, `error`, `isPlaceholder`,
  `refetch()`), with react-query's options under Bloom's names (`enabled`, `staleTime`, `gcTime`,
  `retry: .never | .count(n) | .always`, `refetchInterval`, `refetchOnFocus`, `select`,
  `keepsPrevious`, `placeholder`). `@Query var x: T = spec` reads a shared `QuerySpec`, and
  `@PagedQuery(key:, initialPage:, nextPage:)` reads pages (`pages`, `hasMore`, `isLoadingMore`,
  `loadMore()`). `QueryCache.shared` gets, sets, updates, invalidates (by prefix, exactly, or by
  a predicate), cancels, removes, fetches and prefetches by key; `QueryCache.install(client)`
  shares the cache with an app's react-query client during a port.
- `Mutation` is an `@Observable final class`: `Mutation(key:, optimistic: { cache, x in … },
  onSuccess:, onError:, onSettled:) { x in … }`, called as `try await m(x)` or started with
  `m.start(x)`, with `isPending` and `error`; its optimistic cache edits are rolled back when it
  throws. `Mutation.make(name, optimistic:)` and `run(_:)` keep working.
- `PageOfItems` (a page with `items` and `replacingItems(_:)`) gives `Paged` `mapItems`,
  `removingItems(where:)`, `insertingFirst(_:)` and `allItems`, for optimistic edits of paged keys.
