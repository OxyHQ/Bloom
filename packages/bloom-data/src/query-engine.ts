/**
 * @internal `@oxy.so/bloom-data/query`: the query engine as Bloom's standard library reads it
 * (stdlib/Bloom/models.ts, under `Data.bloom`'s `@Query`, `QueryCache` and `realtime`). An app
 * imports these from the package's root, which exports them too.
 *
 * The standard library imports them from here, never from the root: a bundler keeps a module the
 * root re-exports wherever any screen reads it, and loads it with the root, which the app's first
 * screen already loads for its records. From here the engine is loaded with the first screen that
 * queries, and not at all by an app that never does.
 */
export { queryCache } from './query';
export { KeyedQueryObserver, PagedQueryObserver } from './query-observer';
export { useKeyedQuery, usePagedQuery } from './query-hooks';
export { realtime } from './realtime';
