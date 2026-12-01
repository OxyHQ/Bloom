---
package: '@oxy.so/bloom-data'
bump: minor
section: Added
---

- `connectQueryClient(queryClient)`: an app shares Bloom's query cache with its TanStack
  `QueryClient` as it starts, without loading the cache (no web boot cost). The cache installs the
  client when the first `@Query`, `@PagedQuery`, `Mutation` or `QueryCache` loads.
- The installed client and the cache are one cache for every key both read:
  - **One request per key.** A key's read runs in the client's query, so a TS `useQuery` and a
    `.bloom` `@Query` of the key join each other's read. An invalidation read by both is one request.
  - **Calls reach both caches.** The client's `invalidateQueries`, `refetchQueries`,
    `cancelQueries`, `removeQueries`, `resetQueries` and `clear` reach the cache's keys by the same
    filters (TanStack's prefix match, `predicate`, `type`). That includes keys the client holds no
    copy of. A TS `cancelQueries` before an optimistic `setQueryData` stops a `.bloom` read in
    flight, so it no longer writes over the optimistic value.
  - **Values both ways.** A `setQueryData` reaches the key with its age. A `.bloom` edit,
    optimistic change or rollback reaches TS. `@PagedQuery` and `useInfiniteQuery` share one
    `InfiniteData` value.
  - **Readers count on both sides.** A `.bloom` reader leaving does not abort a read a TS reader
    waits on.
- `partialMatchKey`: TanStack's prefix match, which client filters use.
