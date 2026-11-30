import { environment } from './environment';
import {
  hashKey,
  type QueryCache,
  type QueryEntryState,
  type QueryFetch,
  type QueryKey,
  type QueryReader,
  type QueryRetry,
  queryCache,
} from './query';

/**
 * The readers of keyed queries, with no renderer: what a `@Query(key:)` or a
 * `@PagedQuery` keeps between draws. The React hooks (`query-hooks.ts`) and
 * the DOM renderer's binding both wrap these, so every renderer reads a key
 * with the same semantics:
 *
 * - `setOptions(options)` each draw (a closure written in a view is new on
 *   every one); `sync()` after it applies what changed (the key, `enabled`,
 *   `staleTime`, the interval, focus);
 * - `subscribe(listener)` hears every change of the key's state, and holds
 *   the key while subscribed (its fetch is cancelled when the last reader
 *   leaves, `QueryCache.observe`'s rule);
 * - `view()` is the state a view draws, read when it is told.
 */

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

/** The options whose change re-applies the reader's effects (a fetch, the interval, focus). */
interface Applied {
  readonly cache: QueryCache;
  readonly hash: string;
  readonly enabled: boolean;
  readonly staleTime: number;
  readonly interval: number;
  readonly onFocus: boolean;
}

export class KeyedQueryObserver<R, T = R> {
  private options: KeyedQueryOptions<R, T>;
  private readonly listeners = new Set<() => void>();
  /** The key the reader holds (`cache.observe`), while it has a listener, and its fetch there. */
  private observed:
    | { cache: QueryCache; hash: string; reader: QueryReader; stop: () => void }
    | undefined;
  private applied: Applied | undefined;
  private interval: ReturnType<typeof setInterval> | undefined;
  private focus: { cache: QueryCache; listener: () => void } | undefined;
  /** The last projection, kept while both the raw value and the selector are the same. */
  private selected: { raw: unknown; select: (raw: R) => T; value: T | undefined } | undefined;
  private previous: { hash: string; key: QueryKey; value: T } | undefined;
  private readonly tell = () => {
    for (const listener of [...this.listeners]) listener();
  };
  /** Stable: a view keeps it across draws (`handle.refetch`). */
  readonly handle: QueryHandle = { refetch: () => this.run(true) };

  constructor(options: KeyedQueryOptions<R, T>) {
    this.options = options;
  }

  /** The latest draw's options. */
  setOptions(options: KeyedQueryOptions<R, T>): void {
    this.options = options;
    // The key held keeps a fetch bound to it: a new key's fetch reaches the cache at `sync()`.
    const observed = this.observed;
    if (observed && !this.observeChanged()) {
      observed.reader.fetch = options.fetch as QueryFetch<unknown>;
      observed.reader.enabled = options.enabled ?? true;
    }
  }

  get cache(): QueryCache {
    return this.options.cache ?? queryCache;
  }

  get hash(): string {
    return hashKey(this.options.key);
  }

  /** Hears the key's changes, and holds the key, until the returned stop. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    this.observe();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.unobserve();
    };
  };

  /** The key's state now: a new object on each change (React's snapshot). */
  readonly state = (): QueryEntryState => this.cache.state(this.options.key);

  /**
   * Applies the options to the reader's effects: holds the new key, reads it
   * when it is missing or stale, and keeps the interval and focus reads on
   * the current options. Call after each `setOptions`, once drawn.
   */
  sync(): void {
    if (this.listeners.size > 0 && this.observeChanged()) {
      this.unobserve();
      this.observe();
      // The new key's state may differ from what the listener last read.
      this.tell();
    }
    const now: Applied = {
      cache: this.cache,
      hash: this.hash,
      enabled: this.options.enabled ?? true,
      staleTime: this.options.staleTime ?? 0,
      interval: this.options.refetchInterval ?? 0,
      onFocus: this.options.refetchOnFocus ?? true,
    };
    const was = this.applied;
    this.applied = now;
    const keyChanged = !was || was.cache !== now.cache || was.hash !== now.hash;
    if (keyChanged || was.enabled !== now.enabled || was.staleTime !== now.staleTime)
      this.readIfDue(now);
    if (keyChanged || was.enabled !== now.enabled || was.interval !== now.interval)
      this.restartInterval(now);
    if (
      keyChanged ||
      was.enabled !== now.enabled ||
      was.onFocus !== now.onFocus ||
      was.staleTime !== now.staleTime
    ) {
      this.restartFocus(now);
    }
  }

  /**
   * Stops the reader's effects (an unmounted view); the key is released when its last listener
   * stops. A later `sync()` applies them again (React's development double mount).
   */
  dispose(): void {
    if (this.interval !== undefined) clearInterval(this.interval);
    this.interval = undefined;
    if (this.focus) this.focus.cache.focusListeners.delete(this.focus.listener);
    this.focus = undefined;
    this.applied = undefined;
    if (this.listeners.size === 0) this.unobserve();
  }

  /** What a view draws: the value (selected, or a placeholder) and the state of its reads. */
  view(): KeyedQueryView<T> {
    const options = this.options;
    const state = this.state();
    const hash = this.hash;
    const staleTime = options.staleTime ?? 0;
    let value: T | undefined;
    if (state.hasData) {
      const select = options.select;
      const selected = this.selected;
      if (!select) value = state.data as T;
      else if (selected && selected.raw === state.data && selected.select === select)
        value = selected.value;
      else {
        value = select(state.data as R);
        this.selected = { raw: state.data, select, value };
      }
    }
    let isPlaceholder = false;
    if (state.hasData) {
      this.previous = { hash, key: options.key, value: value as T };
    } else {
      const before = this.previous && this.previous.hash !== hash ? this.previous : undefined;
      if (options.placeholder) {
        value = options.placeholder(before?.value, before?.key);
        isPlaceholder = value !== undefined;
      } else if (options.keepsPrevious && before) {
        value = before.value;
        isPlaceholder = true;
      }
    }
    return {
      value,
      // The first read is due or in flight: not once it failed for good (until read again).
      isLoading: !state.hasData && !isPlaceholder && (state.fetching || state.error === undefined),
      isStale: !state.hasData || state.invalidated || Date.now() - state.updatedAt >= staleTime,
      updatedAt: state.hasData ? new Date(state.updatedAt) : undefined,
      isFetching: state.fetching,
      isRefetching: state.fetching && state.hasData,
      error: state.error,
      isPlaceholder,
      handle: this.handle,
    };
  }

  private run(force: boolean): Promise<unknown> {
    const { key, fetch, retry, gcTime } = this.options;
    return this.cache.run(key, fetch, { retry, gcTime, force });
  }

  private readIfDue(now: Applied): void {
    if (!now.enabled) return;
    const key = this.options.key;
    const entry = this.cache.state(key);
    if (!entry.fetching && this.cache.isStale(key, now.staleTime))
      void this.run(false).catch(() => {});
  }

  private restartInterval(now: Applied): void {
    if (this.interval !== undefined) clearInterval(this.interval);
    this.interval = undefined;
    if (!now.enabled || now.interval <= 0) return;
    this.interval = setInterval(() => void this.run(false).catch(() => {}), now.interval);
  }

  private restartFocus(now: Applied): void {
    if (this.focus) this.focus.cache.focusListeners.delete(this.focus.listener);
    this.focus = undefined;
    if (!now.enabled || !now.onFocus) return;
    const listener = () => {
      if (environment.online && now.cache.isStale(this.options.key, now.staleTime)) {
        void this.run(false).catch(() => {});
      }
    };
    now.cache.focusListeners.add(listener);
    this.focus = { cache: now.cache, listener };
  }

  private observeChanged(): boolean {
    return !this.observed || this.observed.cache !== this.cache || this.observed.hash !== this.hash;
  }

  private observe(): void {
    if (this.observed && !this.observeChanged()) return;
    this.unobserve();
    const cache = this.cache;
    const reader: QueryReader = {
      fetch: this.options.fetch as QueryFetch<unknown>,
      enabled: this.options.enabled ?? true,
    };
    const stop = cache.observe(this.options.key, this.tell, reader);
    this.observed = { cache, hash: this.hash, reader, stop };
  }

  private unobserve(): void {
    this.observed?.stop();
    this.observed = undefined;
  }
}

/** `InfiniteData`'s shape, which TanStack stores and Bloom's `Paged<T>` is. */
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

/** The pages in flight by key, per cache: one `loadMore` at a time for every reader of a key. */
const loadingMore = new WeakMap<QueryCache, Map<string, Promise<unknown>>>();

function flightsOf(cache: QueryCache): Map<string, Promise<unknown>> {
  let flights = loadingMore.get(cache);
  if (!flights) {
    flights = new Map();
    loadingMore.set(cache, flights);
  }
  return flights;
}

/**
 * `@PagedQuery(key:, initialPage:, nextPage:)`'s reader: the key's pages,
 * the first read when missing or stale, the next by `loadMore()`. A refetch
 * reads again as many pages as are held, in order.
 */
export class PagedQueryObserver<T, P> {
  private options: PagedQueryOptions<T, P>;
  private readonly keyed: KeyedQueryObserver<PagedValue<T, P>>;
  readonly handle: PagedQueryHandle;

  constructor(options: PagedQueryOptions<T, P>) {
    this.options = options;
    this.keyed = new KeyedQueryObserver<PagedValue<T, P>>(this.keyedOptions());
    this.handle = { refetch: () => this.keyed.handle.refetch(), loadMore: () => this.loadMore() };
  }

  setOptions(options: PagedQueryOptions<T, P>): void {
    this.options = options;
    this.keyed.setOptions(this.keyedOptions());
  }

  /** Hears the key's changes (a page in flight included) and holds the key. */
  readonly subscribe = (listener: () => void): (() => void) => this.keyed.subscribe(listener);

  /** The key's state now, and whether a page is in flight (React's snapshot). */
  readonly state = (): QueryEntryState => this.keyed.state();

  /** Whether a next page is in flight for the key. */
  readonly loading = (): boolean => flightsOf(this.cache).has(hashKey(this.options.key));

  sync(): void {
    this.keyed.sync();
  }

  dispose(): void {
    this.keyed.dispose();
  }

  view(): PagedQueryView<T, P> {
    const query = this.keyed.view();
    const pages = query.value?.pages ?? [];
    const last = pages[pages.length - 1];
    const next = last === undefined ? undefined : this.options.nextPage(last, pages);
    return {
      ...query,
      pages,
      pageParams: query.value?.pageParams ?? [],
      hasMore: next !== undefined,
      isLoadingMore: this.loading(),
      handle: this.handle,
    };
  }

  private get cache(): QueryCache {
    return this.options.cache ?? queryCache;
  }

  private keyedOptions(): KeyedQueryOptions<PagedValue<T, P>> {
    const options = this.options;
    const { key, enabled, staleTime, gcTime, retry, refetchOnFocus, cache } = options;
    // Bound to these options' key: a refetch of this key never reads another's pages.
    const fetch: QueryFetch<PagedValue<T, P>> = (signal) => this.fetchAll(options, signal);
    return { key, fetch, enabled, staleTime, gcTime, retry, refetchOnFocus, cache };
  }

  /** Every page held, read again in order (one page the first time). */
  private async fetchAll(
    options: PagedQueryOptions<T, P>,
    signal: AbortSignal,
  ): Promise<PagedValue<T, P>> {
    const { fetch, initialPage, nextPage, key } = options;
    const held = (options.cache ?? queryCache).get<PagedValue<T, P>>(key);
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
  }

  private loadMore(): Promise<unknown> {
    const cache = this.cache;
    const flights = flightsOf(cache);
    const { key, fetch, nextPage } = this.options;
    const hash = hashKey(key);
    const inFlight = flights.get(hash);
    if (inFlight) return inFlight;
    const held = cache.get<PagedValue<T, P>>(key);
    const tail = held?.pages[held.pages.length - 1];
    if (!held || tail === undefined) return Promise.resolve(undefined);
    const param = nextPage(tail, held.pages);
    if (param === undefined) return Promise.resolve(undefined);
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
  }
}
