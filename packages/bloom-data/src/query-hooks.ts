import { useEffect, useRef, useSyncExternalStore } from 'react';

import { environment } from './environment';
import {
  hashKey,
  type QueryCache,
  type QueryEntryState,
  type QueryFetch,
  type QueryKey,
  type QueryRetry,
  queryCache,
} from './query';

/** What `@Query(key:)` lowers onto: a key, its fetch and react-query's options, by Bloom's names. */
export interface KeyedQueryOptions<R, T = R> {
  readonly key: QueryKey;
  readonly fetch: QueryFetch<R>;
  /** Default true: a disabled query reads nothing (its value is what the cache holds). */
  readonly enabled?: boolean;
  readonly staleTime?: number;
  readonly gcTime?: number;
  readonly retry?: QueryRetry;
  /** Milliseconds between reads while observed; 0 or none for never. */
  readonly refetchInterval?: number;
  /** Default true: coming to the front (or back online) reads a stale value again. */
  readonly refetchOnFocus?: boolean;
  /** A pure projection of the raw value; the cache keeps the raw one. */
  readonly select?: (raw: R) => T;
  /** Shows the previous key's value while the new key's first read is in flight. */
  readonly keepsPrevious?: boolean;
  /** The value to show before the key's first answer, from the previous key's. */
  readonly placeholder?: (
    previous: T | undefined,
    previousKey: QueryKey | undefined,
  ) => T | undefined;
  /** The cache to read (tests); default the app's one. */
  readonly cache?: QueryCache;
}

/** A `@Query`'s value: `QueryState<T>` in Bloom, the same fields. */
export interface KeyedQueryView<T> {
  readonly value: T | undefined;
  readonly isLoading: boolean;
  readonly isStale: boolean;
  /** When the value was read; a `Date` (`none` before the first answer). */
  readonly updatedAt: Date | undefined;
  readonly isFetching: boolean;
  readonly isRefetching: boolean;
  readonly error: unknown;
  readonly isPlaceholder: boolean;
  /** @internal What `refetch()` reads with. */
  readonly handle: QueryHandle;
}

/** @internal What `QueryState.refetch()` calls. */
export interface QueryHandle {
  refetch(): Promise<unknown>;
}

function useEntryState(cache: QueryCache, key: QueryKey, hash: string): QueryEntryState {
  const subscribe = useRef<
    { hash: string; cache: QueryCache; fn: (l: () => void) => () => void } | undefined
  >(undefined);
  if (!subscribe.current || subscribe.current.hash !== hash || subscribe.current.cache !== cache) {
    subscribe.current = { hash, cache, fn: (listener) => cache.observe(key, listener) };
  }
  return useSyncExternalStore(
    subscribe.current.fn,
    () => cache.state(key),
    () => cache.state(key),
  );
}

/**
 * `@Query(key:, …) var x: T = { signal in … }`: the key's value, read when
 * it is missing or stale, and the state of its reads.
 */
export function useKeyedQuery<R, T = R>(options: KeyedQueryOptions<R, T>): KeyedQueryView<T> {
  const cache = options.cache ?? queryCache;
  const key = options.key;
  const hash = hashKey(key);
  const enabled = options.enabled ?? true;
  const staleTime = options.staleTime ?? 0;
  const state = useEntryState(cache, key, hash);

  // The latest render's options: a closure written in the view is new on every render.
  const latest = useRef(options);
  latest.current = options;
  const fetch: QueryFetch<R> = (signal) => latest.current.fetch(signal);
  const run = (force: boolean) =>
    cache.run(key, fetch, { retry: latest.current.retry, gcTime: latest.current.gcTime, force });

  // biome-ignore lint/correctness/useExhaustiveDependencies: the key's hash is its identity, and the options are read through `latest`
  useEffect(() => {
    if (!enabled) return;
    const entry = cache.state(key);
    if (!entry.fetching && cache.isStale(key, staleTime)) void run(false).catch(() => {});
    else cache.entry(key).fetch = fetch as QueryFetch<unknown>;
  }, [cache, hash, enabled, staleTime, state.invalidated]);

  const interval = options.refetchInterval ?? 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key's hash is its identity, and the options are read through `latest`
  useEffect(() => {
    if (!enabled || interval <= 0) return;
    const timer = setInterval(() => void run(false).catch(() => {}), interval);
    return () => clearInterval(timer);
  }, [cache, hash, enabled, interval]);

  const onFocus = options.refetchOnFocus ?? true;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key's hash is its identity, and the options are read through `latest`
  useEffect(() => {
    if (!enabled || !onFocus) return;
    const listener = () => {
      if (environment.online && cache.isStale(key, staleTime)) void run(false).catch(() => {});
    };
    cache.focusListeners.add(listener);
    return () => {
      cache.focusListeners.delete(listener);
    };
  }, [cache, hash, enabled, onFocus, staleTime]);

  // `select` is pure: its value is kept while the raw value is the same.
  const selected = useRef<{ raw: unknown; value: T | undefined } | undefined>(undefined);
  let value: T | undefined;
  if (state.hasData) {
    const select = options.select;
    if (!select) value = state.data as T;
    else if (selected.current && selected.current.raw === state.data)
      value = selected.current.value;
    else {
      value = select(state.data as R);
      selected.current = { raw: state.data, value };
    }
  }

  const previous = useRef<{ hash: string; key: QueryKey; value: T } | undefined>(undefined);
  let isPlaceholder = false;
  if (!state.hasData) {
    const before =
      previous.current && previous.current.hash !== hash ? previous.current : undefined;
    if (options.placeholder) {
      value = options.placeholder(before?.value, before?.key);
      isPlaceholder = value !== undefined;
    } else if (options.keepsPrevious && before) {
      value = before.value;
      isPlaceholder = true;
    }
  }
  useEffect(() => {
    if (state.hasData) previous.current = { hash, key, value: value as T };
  });

  return {
    value,
    isLoading: !state.hasData && !isPlaceholder,
    isStale: !state.hasData || state.invalidated || Date.now() - state.updatedAt >= staleTime,
    updatedAt: state.hasData ? new Date(state.updatedAt) : undefined,
    isFetching: state.fetching,
    isRefetching: state.fetching && state.hasData,
    error: state.error,
    isPlaceholder,
    handle: { refetch: () => run(true) },
  };
}

/** `InfiniteData`'s shape, which TanStack stores and Bloom's `Paged<T, P>` is. */
export interface PagedValue<T, P> {
  readonly pages: readonly T[];
  readonly pageParams: readonly P[];
}

export interface PagedQueryOptions<T, P> {
  readonly key: QueryKey;
  readonly fetch: (page: P, signal: AbortSignal) => Promise<T>;
  readonly initialPage: P;
  /** The page after `last`, or `undefined` when `last` is the last. */
  readonly nextPage: (last: T, pages: readonly T[]) => P | undefined;
  readonly enabled?: boolean;
  readonly staleTime?: number;
  readonly gcTime?: number;
  readonly retry?: QueryRetry;
  readonly refetchOnFocus?: boolean;
  readonly cache?: QueryCache;
}

export interface PagedQueryView<T, P> extends Omit<KeyedQueryView<PagedValue<T, P>>, 'handle'> {
  readonly pages: readonly T[];
  readonly pageParams: readonly P[];
  readonly hasMore: boolean;
  readonly isLoadingMore: boolean;
  /** @internal */
  readonly handle: PagedQueryHandle;
}

/** @internal What `PagedQueryState.loadMore()` and `refetch()` call. */
export interface PagedQueryHandle extends QueryHandle {
  loadMore(): Promise<unknown>;
}

const loadingMore = new WeakMap<QueryCache, Map<string, Promise<unknown>>>();

/**
 * `@PagedQuery(key:, initialPage:, nextPage:) var x: Page = { page, signal in … }`:
 * the key's pages, the first read when missing or stale, the next by `loadMore()`.
 * A refetch reads again as many pages as are held, in order.
 */
export function usePagedQuery<T, P>(options: PagedQueryOptions<T, P>): PagedQueryView<T, P> {
  const cache = options.cache ?? queryCache;
  const latest = useRef(options);
  latest.current = options;
  const hash = hashKey(options.key);
  const fetchAll: QueryFetch<PagedValue<T, P>> = async (signal) => {
    const { fetch, initialPage, nextPage, key } = latest.current;
    const held = cache.get<PagedValue<T, P>>(key);
    const count = Math.max(1, held?.pages.length ?? 0);
    const pages: T[] = [];
    const pageParams: P[] = [];
    let param: P | undefined = initialPage;
    for (let i = 0; i < count && (i === 0 || param !== undefined); i++) {
      const page = await fetch(param as P, signal);
      pages.push(page);
      pageParams.push(param as P);
      param = nextPage(page, pages);
    }
    return { pages, pageParams };
  };
  const query = useKeyedQuery<PagedValue<T, P>>({
    key: options.key,
    fetch: fetchAll,
    enabled: options.enabled,
    staleTime: options.staleTime,
    gcTime: options.gcTime,
    retry: options.retry,
    refetchOnFocus: options.refetchOnFocus,
    cache,
  });
  const pages = query.value?.pages ?? [];
  const last = pages[pages.length - 1];
  const next = last === undefined ? undefined : options.nextPage(last, pages);
  const flights = loadingMore.get(cache) ?? new Map<string, Promise<unknown>>();
  loadingMore.set(cache, flights);
  const more = useSyncExternalStore(
    (listener) => cache.listen(options.key, listener),
    () => flights.has(hash),
    () => false,
  );
  const loadMore = async (): Promise<unknown> => {
    const inFlight = flights.get(hash);
    if (inFlight) return inFlight;
    const { key, fetch, nextPage } = latest.current;
    const held = cache.get<PagedValue<T, P>>(key);
    const tail = held?.pages[held.pages.length - 1];
    if (!held || tail === undefined) return undefined;
    const param = nextPage(tail, held.pages);
    if (param === undefined) return undefined;
    const controller = new AbortController();
    const flight = fetch(param, controller.signal).then(
      (page) => {
        flights.delete(hash);
        cache.set<PagedValue<T, P>>(key, (old) =>
          old ? { pages: [...old.pages, page], pageParams: [...old.pageParams, param] } : old,
        );
        return page;
      },
      (error: unknown) => {
        flights.delete(hash);
        cache.notify(key);
        throw error;
      },
    );
    flights.set(hash, flight);
    // Tell the readers a page is in flight (`isLoadingMore`).
    cache.notify(key);
    return flight;
  };
  return {
    ...query,
    pages,
    pageParams: query.value?.pageParams ?? [],
    hasMore: next !== undefined,
    isLoadingMore: more,
    handle: { refetch: query.handle.refetch, loadMore },
  };
}
