# Changelog

## 0.6.1

### Fixed

- Ignore late record and list reads on closed account stores so they cannot open a database handle after cleanup.
- Route failed background reads from `useModel` to the store's error reporter and keep the mounted model usable.
- Let pending SQLite reads and writes finish when an account store closes. Concurrent close requests now share one native close, including on a provider remount.

## 0.6.0

### Added

- `QueryCache.updateWhere(where, change)`: changes the value of every key `where` takes that holds
  one. `undefined` from `change` leaves that key alone, and a paged key is skipped. In an
  `optimistic` change it is recorded per key, so a rollback restores them all. With a client
  installed, the client's matching keys that hold a value are taken in first, so a rollback
  restores them in both caches.

## 0.5.0

### Added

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

### Documented

- [Bloom stores](../docs/bloom-data-stores.mdx): where shared state lives when `.bloom`, TS and
  Android all read it. Server data is a keyed query (one cache with TanStack through
  `connectQueryClient`), app state is an `@Observable` store with `static let shared`, and a
  zustand store becomes a TS facade over it.

## 0.4.0

### Added

- `PagedQueryObserver`'s `nextPage` gets TanStack Query's `getNextPageParam` arguments: the last
  page, every page, the last page's param and every page's param. A function that takes only the
  first two still fits.

## 0.3.0

### Added

- `queryCache.configure({ staleTime, gcTime, retry, refetchOnFocus })`: the app's defaults for
  every key's readers (react-query's `defaultOptions.queries`); a key's own options still win, and
  an installed react-query client's defaults apply where none is configured. `QueryDefaults` and
  `QueryRetryRule` (a count, or `(failures, error) => boolean`) are exported. It is the runtime of
  the Bloom language's `QueryCache.shared.configure(…)` (#1229).
- `persists: false` on a keyed query, a paged query or a `QuerySpec`: a key an app's query
  persister keeps out of storage; an installed react-query client's copy of it is made with
  `meta: { persist: false }`.

## 0.2.0

### Added

- Keyed queries: `QueryCache` (`queryCache`, the app's one) holds values by key, one fetch per key,
  fresh for `staleTime`, retried with backoff, cancelled when the key's last reader leaves,
  garbage-collected after `gcTime`, with structural sharing, optimistic records and rollback, and
  invalidation by prefix, exact key or predicate. `useKeyedQuery` and `usePagedQuery` read it in
  React; `install(client)` mirrors it with a react-query client during a port. It is the runtime
  of the Bloom language's `@Query(key:)`, `@PagedQuery`, `Mutation` and `QueryCache`.
- `KeyedQueryObserver` and `PagedQueryObserver`: the keyed-query readers with no renderer, which
  `useKeyedQuery`/`usePagedQuery` wrap for React and the DOM renderer binds to signals
  (`setOptions`, `sync`, `subscribe`, `view`, `dispose`), so both keep one set of semantics.

## 0.1.3

### Added

- `sqlitePersister(open, remove, { json: false })`: a SQLite without its JSON functions (Android's
  own before API 34) reads a list as its row and then its records by id, and the prune passes the
  kept types as parameters. The default (`json: true`, expo-sqlite's) is unchanged.

## 0.1.2

### Fixed

- `useList` and `useRecord` keep their arguments while their key is the same when compiled. The React Compiler dropped the memo that held them (`useMemo(() => args, [key])` became `return args`), so in the compiled `lib/` (the web, since 0.1.1) and in an app that compiles the source, every render subscribed and observed the source again: a feed asked its service in a loop. The hook that holds them is left as written (`'use no memo'`).

## 0.1.1

### Changed

- `lib/` ships compiled by the React Compiler (1.0.0, as Bloom builds it): apps' compiler skips node_modules, so on the web and wherever the `import`/`require` targets resolve, its components memoize as an app's own do. The `react-native` condition still resolves `src/`. The output imports `react/compiler-runtime` (React 19).

## 0.1.0

First release. Bloom's data and state layer: records by id held in memory, read with field-level subscriptions, filled by sources, changed by optimistic actions and realtime events, and copied to SQLite (or IndexedDB on the web) in the background. See `docs/bloom-data.mdx` in the Bloom repository.

It is 0.x on purpose: its API is still growing (bounded persistence, source invalidation and durable actions are in progress), and a minor release may change it.

### Added

- `entity`, `list`, `source`, `action` and `realtime`, read with `useEntity`, `useList`, `useRecord` and `useListState`.
- The background copy: `@oxy.so/bloom-data/sqlite` (the `expo-sqlite` database the app passes in) and `@oxy.so/bloom-data/indexeddb`.
- React 19 is its only peer.
