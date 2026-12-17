import { environment, sleep, waitUntil } from './environment';
import { bindQueryClient } from './query-client';

/**
 * Bloom's keyed queries: a cache of values by key, each read by a fetch the
 * caller gives, the runtime of `@Query(key:)`, `@PagedQuery`, `Mutation` and
 * `QueryCache` (`stdlib/Bloom/Data.bloom`). The spec (section 12, "keyed
 * queries") states the semantics every backend keeps:
 *
 * - equal keys share one value and one fetch: a second reader joins the
 *   fetch in flight;
 * - a value is fresh for `staleTime` after it was read (default 0); a fresh
 *   value is not read again when a view appears, a stale one is shown and
 *   read again;
 * - a failure retries with exponential backoff (1s, 2s, 4s … capped at 30s),
 *   three times by default, and the value already held stays;
 * - the fetch's signal fires when the key's last reader leaves, when the key
 *   is cancelled, and when a refetch supersedes it; a cancelled fetch changes
 *   nothing;
 * - coming to the front reads stale, observed keys again;
 * - an unobserved key leaves memory after `gcTime` (default 5 minutes);
 * - an answer equal to the value held keeps the value held (structural
 *   sharing), so nothing re-renders.
 *
 * Keys are arrays of strings, numbers, Booleans and plain objects (TanStack
 * Query's keys, hashed the same way), so a port can share one set of keys with
 * the app's react-query client through `install` until its last TS reader is
 * gone.
 */

export type QueryKey = readonly unknown[];

/** What a keyed fetch is given and gives back. */
export type QueryFetch<R> = (signal: AbortSignal) => Promise<R>;

/** How often a failed fetch is tried again: a count, or `Infinity`. */
export type QueryRetry = number;

/**
 * Whether a failed fetch is tried again, by the failures so far (0 at the first) and the error:
 * an installed react-query client's `retry` function (`QueryCache.install`).
 */
export type QueryRetryRule = QueryRetry | ((failures: number, error: unknown) => boolean);

/**
 * The options a key's readers take when they give none (react-query's `defaultOptions.queries`):
 * `QueryCache.configure`, or an installed client's own.
 */
export interface QueryDefaults {
  readonly staleTime?: number;
  readonly gcTime?: number;
  readonly retry?: QueryRetryRule;
  readonly refetchOnFocus?: boolean;
  /**
   * While the device is offline a read waits instead of failing, and its state says `paused`
   * (react-query's `networkMode: 'online'`, `fetchStatus: 'paused'`); it starts when the device
   * is back online. Off by default: a read is tried whatever the network says.
   */
  readonly pausesOffline?: boolean;
}

/** A key's shared options: `QuerySpec` in Bloom (react-query's `queryOptions`). */
export interface QuerySpecValue<R> {
  readonly key: QueryKey;
  readonly fetch: QueryFetch<R>;
  /** Milliseconds a value is fresh. Default 0. */
  readonly staleTime?: number;
  /** Milliseconds an unobserved key stays. Default 5 minutes. */
  readonly gcTime?: number;
  readonly retry?: QueryRetry;
  /**
   * Default true. False: an installed client's copy of the key is built with
   * `meta: { persist: false }`, which an app's query persister reads to keep it
   * out of storage (protected bodies, signed links).
   */
  readonly persists?: boolean;
}

/** A key's state as its readers see it; a new object on every change. */
export interface QueryEntryState<R = unknown> {
  readonly data: R | undefined;
  readonly hasData: boolean;
  /** When the value was read or set (ms since 1970); 0 before. */
  readonly updatedAt: number;
  readonly error: unknown;
  readonly fetching: boolean;
  /** A read is due but waits for the network (`pausesOffline`, the device offline). */
  readonly paused: boolean;
  /** Marked stale by `invalidate`, whatever its age. */
  readonly invalidated: boolean;
}

const EMPTY: QueryEntryState<never> = {
  data: undefined,
  hasData: false,
  updatedAt: 0,
  error: undefined,
  fetching: false,
  paused: false,
  invalidated: false,
};

const DEFAULT_GC = 5 * 60_000;
const DEFAULT_RETRY = 3;

/** TanStack Query's key hash: JSON, with every plain object's keys sorted. */
export function hashKey(key: QueryKey): string {
  return JSON.stringify(key, (_, value: unknown) =>
    isPlainObject(value)
      ? Object.keys(value)
          .sort()
          .reduce<Record<string, unknown>>((out, k) => {
            out[k] = value[k];
            return out;
          }, {})
      : value,
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Whether `key` starts with every element of `prefix` (TanStack's partial match). */
export function keyStartsWith(key: QueryKey, prefix: QueryKey): boolean {
  if (prefix.length > key.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (hashKey([key[i]]) !== hashKey([prefix[i]])) return false;
  }
  return true;
}

/**
 * TanStack's prefix match (`partialMatchKey`): each element of `prefix` equals
 * the key's, an object one by the fields it names. Unlike `keyStartsWith`,
 * `null` and `undefined` differ. A react-query call's filters match this way.
 */
export function partialMatchKey(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (b.length > a.length) return false;
      for (let i = 0; i < b.length; i++) if (!partialMatchKey(a[i], b[i])) return false;
      return true;
    }
    const aObj = a as Record<string, unknown>;
    const bObj = b as Record<string, unknown>;
    for (const k of Object.keys(bObj)) if (!partialMatchKey(aObj[k], bObj[k])) return false;
    return true;
  }
  return false;
}

/** `PagedValue`'s shape (TanStack's `InfiniteData`): a paged key's value. */
function isPagedValue(value: unknown): boolean {
  if (!isPlainObject(value)) return false;
  const paged = value as { readonly pages?: unknown; readonly pageParams?: unknown };
  return Array.isArray(paged.pages) && Array.isArray(paged.pageParams);
}

/** `next` where it differs from `previous`, else `previous`'s own parts (structural sharing). */
export function replaceEqualDeep<T>(previous: unknown, next: T): T {
  if (previous === next) return previous as T;
  const both = Array.isArray(previous) && Array.isArray(next);
  if (!both && !(isPlainObject(previous) && isPlainObject(next))) return next;
  const prev = previous as Record<string, unknown>;
  const nextObj = next as Record<string, unknown>;
  const keys = Object.keys(nextObj);
  const out: Record<string, unknown> | unknown[] = both ? [] : {};
  let same = keys.length === Object.keys(prev).length;
  for (const k of keys) {
    const value = replaceEqualDeep(prev[k], nextObj[k]);
    (out as Record<string, unknown>)[k] = value;
    if (value !== prev[k] || !(k in prev)) same = false;
  }
  return (same ? previous : out) as T;
}

/**
 * @internal A reader holding a key (`observe`): the fetch it reads that key
 * with, bound to that key, and whether it reads at all (`enabled`). The
 * reader keeps both current while it reads the same key, and `observe`'s
 * stop drops it when the reader leaves or moves to another key.
 */
export interface QueryReader {
  fetch: QueryFetch<unknown>;
  enabled: boolean;
}

class Entry {
  state: QueryEntryState = EMPTY;
  readonly listeners = new Set<() => void>();
  observers = 0;
  /** The readers holding the key: `invalidate` and `refetch` read it again with an enabled one's fetch. */
  readonly readers = new Set<QueryReader>();
  controller: AbortController | undefined;
  inFlight: Promise<unknown> | undefined;
  /** A request beside the key's read (a next page), aborted with it (`runBeside`). */
  beside: { readonly controller: AbortController; readonly flight: Promise<unknown> } | undefined;
  /** The fetch and options the latest read was given: what an unobserved key is read again with. */
  fetch: QueryFetch<unknown> | undefined;
  /** The latest reader's own (`undefined`: the cache's default). */
  retry: QueryRetryRule | undefined;
  gcTime: number | undefined;
  gcTimer: ReturnType<typeof setTimeout> | undefined;
  /** False when a reader said the key is not persisted (an installed client's copy says so). */
  persists = true;
  /**
   * Set while the key's read runs in an installed client's query (`fetchVia`):
   * the request this cache started there, if any, to abort when no one waits.
   */
  via: { own: AbortController | undefined } | undefined;

  constructor(
    readonly key: QueryKey,
    readonly hash: string,
  ) {}
}

/**
 * What an app's react-query client offers the bridge (`install`), read untyped:
 * a TanStack Query v5 `QueryClient`. The optional members make the bridge
 * exact (one read per key for both caches, a TS cancellation reaching a Bloom
 * read); without them it mirrors values and invalidations only.
 */
export interface InstalledClient {
  getDefaultOptions?(): { queries?: Record<string, unknown> };
  getQueryData(key: QueryKey): unknown;
  /** When the key's value was written, whether it was invalidated, whether it is being read. */
  getQueryState?(key: QueryKey): ClientQueryState | undefined;
  setQueryData(key: QueryKey, value: unknown, options?: { updatedAt?: number }): unknown;
  invalidateQueries(filters?: ClientFilters, options?: unknown): unknown;
  cancelQueries(filters?: ClientFilters, options?: unknown): unknown;
  removeQueries?(filters?: ClientFilters): unknown;
  refetchQueries?(filters?: ClientFilters, options?: unknown): unknown;
  resetQueries?(filters?: ClientFilters, options?: unknown): unknown;
  clear?(): unknown;
  /** Reads the key with `queryFn`, or joins the key's read in flight. */
  fetchQuery?(options: ClientFetchOptions): Promise<unknown>;
  getQueryCache?(): {
    subscribe(listener: (event: ClientCacheEvent) => void): () => void;
    /** react-query's: the key's query, made with these options when there is none. */
    build?(
      client: unknown,
      options: { queryKey: QueryKey; meta?: Record<string, unknown> },
    ): unknown;
    find?(filters: { queryKey: QueryKey; exact: true }): ClientQuery | undefined;
    /** react-query's: the queries `filters` match (`updateWhere` takes the ones holding a value). */
    findAll?(filters: { predicate: (query: ClientQuery) => boolean }): readonly ClientQuery[];
  };
}

/** A react-query `Query`, as much of it as the bridge reads. */
export interface ClientQuery {
  readonly queryKey: QueryKey;
  readonly queryHash?: string;
  readonly state?: ClientQueryState;
  /** `'infinite'` for a `useInfiniteQuery`'s (TanStack 5.80 and later). */
  readonly queryType?: string;
  /** Read for `getNextPageParam` (an infinite query's, before TanStack 5.80's `queryType`). */
  readonly options?: object;
  getObserversCount?(): number;
}

export interface ClientQueryState {
  readonly data?: unknown;
  readonly dataUpdatedAt?: number;
  readonly isInvalidated?: boolean;
  readonly fetchStatus?: string;
}

/** react-query's `QueryFilters`, as much of them as the bridge reads. */
export interface ClientFilters {
  readonly queryKey?: QueryKey;
  readonly exact?: boolean;
  readonly predicate?: (query: ClientQuery) => boolean;
  readonly type?: 'all' | 'active' | 'inactive';
  readonly refetchType?: 'all' | 'active' | 'inactive' | 'none';
  readonly [option: string]: unknown;
}

interface ClientFetchOptions {
  readonly queryKey: QueryKey;
  readonly queryFn: (context: { readonly signal?: AbortSignal }) => Promise<unknown>;
  readonly retry?: QueryRetryRule;
  readonly staleTime?: number;
  readonly gcTime?: number;
  readonly meta?: Record<string, unknown>;
}

interface ClientCacheEvent {
  readonly type: string;
  readonly query?: ClientQuery;
  readonly action?: { readonly type: string; readonly manual?: boolean };
}

/** The client's methods the bridge wraps, so a call on either side reaches both caches. */
const WRAPPED = [
  'invalidateQueries',
  'refetchQueries',
  'cancelQueries',
  'removeQueries',
  'resetQueries',
  'clear',
] as const;
type Wrapped = (typeof WRAPPED)[number];

/** Which keys a call reaches: those starting with `key`, exactly `key`, or a predicate's. */
export interface KeyFilter {
  readonly key?: QueryKey;
  readonly exact?: boolean;
  readonly where?: (key: QueryKey) => boolean;
}

/** What `invalidate` reads again now: the observed keys (default), all, or none. */
export type RefetchScope = 'active' | 'all' | 'none';

/** A `KeyFilter`, and (a client's `type`) whether the key is observed. */
interface MatchFilter extends KeyFilter {
  readonly observed?: boolean;
  /** A react-query call's: prefixes match as TanStack's do (`partialMatchKey`). */
  readonly tanstack?: boolean;
}

/** A key's value before an optimistic change: what a failed mutation restores. */
interface Snapshot {
  readonly key: QueryKey;
  readonly state: QueryEntryState;
}

/** The keys an optimistic change wrote, and their values before it. */
export class OptimisticRecord {
  readonly snapshots = new Map<string, Snapshot>();
}

export class QueryCache {
  private readonly entries = new Map<string, Entry>();
  private client: InstalledClient | undefined;
  private stopClient: (() => void) | undefined;
  /** Set while the cache writes into an installed client, so its echo is not read back. */
  private writingClient = false;
  private recording: OptimisticRecord | undefined;
  private readonly pendingMutations = new Map<string, Set<{ readonly args: unknown }>>();
  private readonly mutationListeners = new Set<() => void>();
  private focusStop: (() => void) | undefined;
  private configured: QueryDefaults = {};
  private clientDefaults: QueryDefaults = {};

  /** What a reader that gives no `staleTime`/`gcTime`/`retry`/`refetchOnFocus` takes. */
  get defaults(): QueryDefaults {
    return { ...this.clientDefaults, ...this.configured };
  }

  /** Sets the app's defaults for every key's readers (react-query's `defaultOptions.queries`). */
  configure(defaults: QueryDefaults): void {
    this.configured = { ...this.configured, ...defaults };
  }

  // ---- reading -------------------------------------------------------------

  /** The key's value, or `undefined`. */
  get<T>(key: QueryKey): T | undefined {
    const entry = this.entries.get(hashKey(key));
    if (entry?.state.hasData) return entry.state.data as T;
    return this.client?.getQueryData(key) as T | undefined;
  }

  /** @internal The key's entry, made when first read. */
  entry(key: QueryKey): Entry {
    const hash = hashKey(key);
    let entry = this.entries.get(hash);
    if (!entry) {
      entry = new Entry(key, hash);
      this.entries.set(hash, entry);
      // A value the client holds is this key's, with its age and its invalidation.
      const client = this.client;
      const held = client?.getQueryState ? client.getQueryState(key) : undefined;
      const data = held ? held.data : client?.getQueryData(key);
      if (data !== undefined)
        entry.state = {
          ...EMPTY,
          data,
          hasData: true,
          updatedAt: held?.dataUpdatedAt || Date.now(),
          invalidated: held?.isInvalidated ?? false,
        };
      this.scheduleGc(entry);
    }
    return entry;
  }

  /** @internal The key's current state (a new object on each change). */
  state(key: QueryKey): QueryEntryState {
    return this.entries.get(hashKey(key))?.state ?? EMPTY;
  }

  /** @internal Listens to one key's changes. */
  listen(key: QueryKey, listener: () => void): () => void {
    const entry = this.entry(key);
    entry.listeners.add(listener);
    return () => {
      entry.listeners.delete(listener);
    };
  }

  /** @internal Tells the key's readers to read again (a state kept beside the cache changed). */
  notify(key: QueryKey): void {
    const entry = this.entries.get(hashKey(key));
    if (entry) for (const listener of [...entry.listeners]) listener();
  }

  /**
   * @internal A reader that keeps the key in memory and is told its changes;
   * the cache reads the key again with `reader`'s fetch until the stop.
   */
  observe(key: QueryKey, listener: () => void, reader: QueryReader): () => void {
    const entry = this.entry(key);
    entry.observers++;
    entry.listeners.add(listener);
    entry.readers.add(reader);
    if (entry.gcTimer !== undefined) {
      clearTimeout(entry.gcTimer);
      entry.gcTimer = undefined;
    }
    this.connectFocus();
    return () => {
      entry.listeners.delete(listener);
      entry.readers.delete(reader);
      entry.observers--;
      if (entry.observers === 0) {
        // The last reader left: its fetch has no one to answer.
        this.abort(entry);
        this.scheduleGc(entry);
      }
    };
  }

  /** Whether the key's value is older than `staleTime` (or was invalidated, or is missing). */
  isStale(key: QueryKey, staleTime = 0): boolean {
    const state = this.state(key);
    return !state.hasData || state.invalidated || Date.now() - state.updatedAt >= staleTime;
  }

  // ---- fetching ------------------------------------------------------------

  /**
   * @internal Reads the key with `fetch`: joins the fetch in flight, or with
   * `force` supersedes it. Resolves with the value; rejects with the fetch's
   * last error (or the cancellation).
   */
  run<R>(
    key: QueryKey,
    fetch: QueryFetch<R>,
    options: { retry?: QueryRetry; gcTime?: number; force?: boolean; persists?: boolean } = {},
  ): Promise<R> {
    const entry = this.entry(key);
    entry.fetch = fetch as QueryFetch<unknown>;
    if (options.retry !== undefined) entry.retry = options.retry;
    if (options.gcTime !== undefined) entry.gcTime = options.gcTime;
    if (options.persists === false) entry.persists = false;
    // A refetch supersedes a read in flight only when a value is held: the
    // first read of a key is joined, not restarted (react-query's
    // `cancelRefetch` keeps the same rule), so an invalidation as a view
    // appears reads the key once.
    if (entry.inFlight && (!options.force || !entry.state.hasData))
      return entry.inFlight as Promise<R>;
    if (entry.inFlight) this.abort(entry);
    const controller = new AbortController();
    entry.controller = controller;
    this.write(entry, { ...entry.state, fetching: true });
    const retry = entry.retry ?? this.defaults.retry ?? DEFAULT_RETRY;
    const again = (failures: number, error: unknown) =>
      typeof retry === 'function' ? retry(failures, error) : failures < retry;
    const pausesOffline = this.defaults.pausesOffline === true;
    // With `pausesOffline`, each try waits for the network first, its state `paused` meanwhile.
    const online = async (): Promise<void> => {
      if (!pausesOffline || environment.online) return;
      if (entry.controller === controller) this.write(entry, { ...entry.state, paused: true });
      try {
        await waitUntil(() => environment.online, controller.signal);
      } finally {
        if (entry.controller === controller && entry.state.paused)
          this.write(entry, { ...entry.state, paused: false });
      }
    };
    const attempt = async (): Promise<R> => {
      for (let failures = 0; ; failures++) {
        try {
          await online();
          return await fetch(controller.signal);
        } catch (error) {
          if (controller.signal.aborted || !again(failures, error)) throw error;
          await sleep(Math.min(1000 * 2 ** failures, 30_000), controller.signal);
        }
      }
    };
    // With a client installed, the read runs in the client's query of the key: a TS `useQuery`
    // of the key joins it, and it joins theirs (one request for both caches).
    const shared = this.sharesRead(entry.key);
    const read = shared
      ? this.fetchVia(entry, fetch as QueryFetch<unknown>, controller.signal, retry)
      : attempt();
    const flight = (read as Promise<R>).then(
      (value) => {
        if (entry.controller !== controller) return value;
        this.settle(entry);
        const data = replaceEqualDeep(entry.state.data, value);
        this.write(entry, {
          data,
          hasData: true,
          updatedAt: Date.now(),
          error: undefined,
          fetching: false,
          paused: false,
          invalidated: false,
        });
        // A read in the client's query wrote the client already.
        if (!shared) this.toClient(entry.key, data);
        return data;
      },
      (error: unknown) => {
        if (entry.controller === controller) {
          this.settle(entry);
          this.write(entry, {
            ...entry.state,
            fetching: false,
            paused: false,
            // A read the client cancelled changes nothing either.
            error: controller.signal.aborted || isAbort(error) ? entry.state.error : error,
          });
        }
        throw error;
      },
    );
    entry.inFlight = flight;
    // A reader that does not wait (a view) must not see an unhandled rejection.
    flight.catch(() => {});
    return flight;
  }

  /**
   * @internal Runs `request` beside the key's read (a paged reader's next
   * page), one per key at a time. It is aborted with the key's read: on
   * `cancel`, when the last reader leaves, when a refetch supersedes it. An
   * aborted request's answer is dropped, even from a fetch that ignored its
   * signal; else `apply` writes it. Resolves or rejects as `request` does.
   */
  runBeside<V>(
    key: QueryKey,
    request: (signal: AbortSignal) => Promise<V>,
    apply: (value: V) => void,
  ): Promise<V> {
    const entry = this.entry(key);
    if (entry.beside) return entry.beside.flight as Promise<V>;
    const controller = new AbortController();
    // Whether this request is still the key's (not aborted); it stops being so.
    const finish = (): boolean => {
      if (entry.beside?.controller !== controller) return false;
      entry.beside = undefined;
      return true;
    };
    const flight = request(controller.signal).then(
      (value) => {
        if (finish()) {
          apply(value);
          this.tell(entry);
        }
        return value;
      },
      (error: unknown) => {
        if (finish()) this.tell(entry);
        throw error;
      },
    );
    entry.beside = { controller, flight };
    // Its readers learn a request is in flight (`isLoadingMore`).
    this.tell(entry);
    return flight;
  }

  /** @internal The key's request beside its read in flight (`runBeside`), if any. */
  besideFlight(key: QueryKey): Promise<unknown> | undefined {
    return this.entries.get(hashKey(key))?.beside?.flight;
  }

  /** Reads the key unless its value is fresh, and gives the value (`fetchQuery`). */
  async fetch<R>(spec: QuerySpecValue<R>): Promise<R> {
    if (!this.isStale(spec.key, spec.staleTime ?? this.defaults.staleTime ?? 0))
      return this.state(spec.key).data as R;
    return this.run(spec.key, spec.fetch, {
      retry: spec.retry,
      gcTime: spec.gcTime,
      persists: spec.persists,
    });
  }

  /** `fetch` whose failure is dropped: warms the key for a view about to read it. */
  async prefetch<R>(spec: QuerySpecValue<R>): Promise<void> {
    try {
      await this.fetch(spec);
    } catch {
      // A prefetch is a hint; the view's own read reports the failure.
    }
  }

  /**
   * Reads the matching observed keys again now (with the fetch their reader
   * gave) and waits for them; the others are read when next observed.
   */
  async refetch(filter: KeyFilter): Promise<void> {
    // An installed client's readers of the keys are read again first, and waited for (a TS
    // `useQuery` of the key); this cache's readers then join those reads.
    const reading = this.echo(filter, (client, filters) =>
      client.refetchQueries
        ? client.refetchQueries({ ...filters, type: 'active' })
        : client.invalidateQueries(filters),
    );
    await Promise.all([Promise.resolve(reading).catch(() => {}), this.refetchHere(filter)]);
  }

  /** `refetch` of this cache's keys only. */
  private refetchHere(filter: MatchFilter): Promise<void> {
    const flights: Promise<unknown>[] = [];
    for (const entry of this.matching(filter)) {
      const fetch = this.readerFetch(entry);
      if (fetch) flights.push(this.run(entry.key, fetch, { force: true }).catch(() => {}));
    }
    return Promise.all(flights).then(() => {});
  }

  // ---- writing ---------------------------------------------------------------

  /** Sets the key's value, or changes it with `update(old)`; `undefined` from it changes nothing. */
  set<T>(key: QueryKey, value: T | ((old: T | undefined) => T | undefined)): void {
    const entry = this.entry(key);
    const old = entry.state.hasData ? (entry.state.data as T) : undefined;
    const next =
      typeof value === 'function' ? (value as (old: T | undefined) => T | undefined)(old) : value;
    if (next === undefined) return;
    this.remember(entry);
    this.write(entry, {
      ...entry.state,
      data: replaceEqualDeep(old, next),
      hasData: true,
      updatedAt: Date.now(),
      error: undefined,
    });
    this.toClient(key, entry.state.data);
  }

  /**
   * Changes the value of every key `where` takes that holds one with
   * `change(old)`; `undefined` from it leaves that key alone. A paged key's
   * pages are never given to it: `where` picks keys holding values of one
   * type. With a client installed, its matching keys that hold a value are
   * taken in first (not as a change), so a rollback restores both caches.
   */
  updateWhere<T>(where: (key: QueryKey) => boolean, change: (old: T) => T | undefined): void {
    const queries = this.writingClient
      ? undefined
      : this.client?.getQueryCache?.().findAll?.({ predicate: (query) => where(query.queryKey) });
    for (const query of queries ?? [])
      if (query.state?.data !== undefined) this.entry(query.queryKey);
    for (const entry of this.matching({ where })) {
      const old = entry.state.hasData ? entry.state.data : undefined;
      if (old === undefined || old === null || isPagedValue(old)) continue;
      this.set<T>(entry.key, () => change(old as T));
    }
  }

  /**
   * Marks the matching keys stale. The observed ones are read again now
   * (`refetch: 'active'`, the default), every one (`'all'`) or none.
   */
  invalidate(filter: KeyFilter, refetch: RefetchScope = 'active'): void {
    // The client first: its readers' reads start, and this cache's readers join them.
    this.echo(filter, (client, filters) =>
      client.invalidateQueries({ ...filters, refetchType: refetch }),
    );
    void this.invalidateHere(filter, refetch);
  }

  /** `invalidate` of this cache's keys only; resolves when the reads it started settle. */
  private invalidateHere(filter: MatchFilter, refetch: RefetchScope): Promise<void> {
    const flights: Promise<unknown>[] = [];
    for (const entry of this.matching(filter)) {
      this.write(entry, { ...entry.state, invalidated: true });
      // `'all'` reaches the unobserved keys too, not a key whose readers are all disabled.
      const fetch =
        refetch === 'none'
          ? undefined
          : (this.readerFetch(entry) ??
            (refetch === 'all' && entry.observers === 0 ? entry.fetch : undefined));
      if (fetch) flights.push(this.run(entry.key, fetch, { force: true }).catch(() => {}));
    }
    return Promise.all(flights).then(() => {});
  }

  /** Stops the matching keys' fetches in flight; their values stay as they were. */
  cancel(filter: KeyFilter): void {
    this.echo(filter, (client, filters) => client.cancelQueries(filters));
    this.cancelHere(filter);
  }

  private cancelHere(filter: MatchFilter): void {
    for (const entry of this.matching(filter)) this.abort(entry, true);
  }

  /** Forgets the matching keys: a reader reads them again from the start. */
  remove(filter: KeyFilter): void {
    this.echo(filter, (client, filters) => client.removeQueries?.(filters));
    this.removeHere(filter);
  }

  private removeHere(filter: MatchFilter): void {
    for (const entry of this.matching(filter)) {
      this.abort(entry, true);
      if (entry.observers > 0) {
        this.write(entry, EMPTY);
        const fetch = this.readerFetch(entry);
        if (fetch) void this.run(entry.key, fetch).catch(() => {});
      } else {
        if (entry.gcTimer !== undefined) clearTimeout(entry.gcTimer);
        this.entries.delete(entry.hash);
      }
    }
  }

  /** Forgets every key and mutation (tests; an account switch). */
  clear(): void {
    for (const entry of this.entries.values()) {
      // Forgotten, not changed: no reader is told.
      entry.listeners.clear();
      this.abort(entry, true);
      if (entry.gcTimer !== undefined) clearTimeout(entry.gcTimer);
    }
    this.entries.clear();
    this.pendingMutations.clear();
  }

  // ---- optimistic changes ---------------------------------------------------

  /**
   * Runs `change` recording the value of every key it sets first, so
   * `rollback` restores them all (a mutation's `optimistic:`).
   */
  optimistic(change: () => void): OptimisticRecord {
    const record = new OptimisticRecord();
    const outer = this.recording;
    this.recording = record;
    try {
      change();
    } finally {
      this.recording = outer;
    }
    return record;
  }

  /** Puts back what an optimistic change replaced. */
  rollback(record: OptimisticRecord): void {
    for (const { key, state } of record.snapshots.values()) {
      const entry = this.entry(key);
      this.write(entry, { ...state, fetching: entry.state.fetching });
      if (state.hasData) this.toClient(key, state.data);
      // The key was empty: an installed client must not keep the optimistic value either.
      else if (this.client?.removeQueries && !this.writingClient)
        this.intoClient(() => this.client?.removeQueries?.({ queryKey: key, exact: true }));
    }
  }

  /** @internal A mutation with key `key` started with `args`: until `done`, `pending` lists them. */
  mutationStarted(key: QueryKey, args: unknown): () => void {
    const hash = hashKey(key);
    const token = { args };
    let set = this.pendingMutations.get(hash);
    if (!set) {
      set = new Set();
      this.pendingMutations.set(hash, set);
    }
    set.add(token);
    this.tellMutations();
    return () => {
      set.delete(token);
      if (set.size === 0) this.pendingMutations.delete(hash);
      this.tellMutations();
    };
  }

  /** The arguments of the mutations with key `key` in flight (`useMutationState`'s). */
  pending(key: QueryKey): unknown[] {
    return [...(this.pendingMutations.get(hashKey(key)) ?? [])].map((t) => t.args);
  }

  /** @internal */
  listenMutations(listener: () => void): () => void {
    this.mutationListeners.add(listener);
    return () => {
      this.mutationListeners.delete(listener);
    };
  }

  // ---- the port's bridge ------------------------------------------------------

  /**
   * During a port only: mirrors this cache and the app's react-query client,
   * so a `.bloom` `@Query` and a TS `useQuery` of one key share its value.
   * What either side sets or fetches the other holds; an invalidation or a
   * cancellation of one reaches the other. Returns the uninstall.
   */
  install(client: InstalledClient): () => void {
    this.stopClient?.();
    this.client = client;
    this.clientDefaults = clientDefaults(client);
    // Values: what the client reads or is given reaches the key here.
    const stop = client.getQueryCache?.().subscribe((event) => {
      if (this.writingClient || event.type !== 'updated' || !event.query) return;
      const entry = this.entries.get(hashKey(event.query.queryKey));
      if (!entry) return;
      const action = event.action?.type;
      if (action === 'success') {
        // A read this cache waits on in the client writes the key when it answers.
        if (entry.via && !event.action?.manual) return;
        const data = event.query.state?.data;
        if (data === undefined || data === entry.state.data) return;
        this.write(entry, {
          ...entry.state,
          data: replaceEqualDeep(entry.state.data, data),
          hasData: true,
          updatedAt: event.query.state?.dataUpdatedAt || Date.now(),
          error: undefined,
          invalidated: false,
        });
      } else if (action === 'invalidate') {
        // A query invalidated directly (`query.invalidate()`); the client's
        // `invalidateQueries` reaches every matching key through its wrapper.
        void this.invalidateHere({ key: entry.key, exact: true }, 'active');
      }
    });
    // Calls: the client's cache-wide methods reach this cache's keys too, by the same filters,
    // including keys the client holds no copy of and reads in flight (`cancelQueries` before an
    // optimistic `setQueryData` stops a Bloom read from writing over it).
    const unwrap = this.wrapClient(client);
    this.stopClient = () => {
      stop?.();
      unwrap();
      if (this.client === client) {
        this.client = undefined;
        this.clientDefaults = {};
      }
      this.stopClient = undefined;
    };
    return this.stopClient;
  }

  /** Undoes `install`. */
  uninstall(): void {
    this.stopClient?.();
  }

  /** Wraps the client's cache-wide methods; returns their restore. */
  private wrapClient(client: InstalledClient): () => void {
    const target = client as unknown as Record<Wrapped, unknown>;
    const restores: (() => void)[] = [];
    for (const name of WRAPPED) {
      const original = target[name];
      if (typeof original !== 'function') continue;
      const had = Object.getOwnPropertyDescriptor(client, name) !== undefined;
      const local = (filters: ClientFilters | undefined): Promise<void> | void => {
        const filter = this.fromClientFilters(filters);
        switch (name) {
          case 'invalidateQueries':
            return this.invalidateHere(filter, refetchScope(filters));
          case 'refetchQueries':
            return this.refetchHere(filter);
          case 'cancelQueries':
            return this.cancelHere(filter);
          case 'removeQueries':
          case 'clear':
            return this.removeHere(filter);
          case 'resetQueries':
            this.removeHere(filter);
            return;
        }
      };
      const cache = this;
      target[name] = function (this: unknown, ...args: unknown[]) {
        // A call the bridge makes, or the client's own nested one (`invalidateQueries` calls
        // `refetchQueries`): the client only.
        if (cache.writingClient || cache.client !== client)
          return (original as (...a: unknown[]) => unknown).apply(this, args);
        // The client first, so this cache's reads join the reads it starts.
        const result = cache.intoClient(() =>
          (original as (...a: unknown[]) => unknown).apply(this, args),
        );
        const here = local(name === 'clear' ? undefined : (args[0] as ClientFilters | undefined));
        if (!(result instanceof Promise)) return result;
        return Promise.all([result, here]).then(() => undefined);
      };
      restores.push(() => {
        if (had) target[name] = original;
        else delete target[name];
      });
    }
    return () => {
      for (const restore of restores) restore();
    };
  }

  // ---- internals ----------------------------------------------------------------

  private matching(filter: MatchFilter): Entry[] {
    const out: Entry[] = [];
    const hash = filter.key && filter.exact ? hashKey(filter.key) : undefined;
    for (const entry of this.entries.values()) {
      if (
        hash !== undefined
          ? entry.hash !== hash
          : filter.key &&
            !(filter.tanstack
              ? partialMatchKey(entry.key, filter.key)
              : keyStartsWith(entry.key, filter.key))
      ) {
        continue;
      }
      if (filter.observed !== undefined && filter.observed !== entry.observers > 0) continue;
      if (filter.where && !filter.where(entry.key)) continue;
      out.push(entry);
    }
    return out;
  }

  /** A react-query filter as this cache's: its key, `exact`, `predicate` and `type`. */
  private fromClientFilters(filters: ClientFilters | undefined): MatchFilter {
    const predicate = filters?.predicate;
    const type = filters?.type;
    return {
      key: filters?.queryKey,
      exact: filters?.exact,
      tanstack: true,
      observed: type === 'active' ? true : type === 'inactive' ? false : undefined,
      // The predicate is given the client's query of the key, or one made of the key alone.
      where: predicate
        ? (key) => predicate(this.clientQuery(key) ?? { queryKey: key, queryHash: hashKey(key) })
        : undefined,
    };
  }

  /** Calls `call` on the installed client with `filter` as its filters (none for an empty filter). */
  private echo(
    filter: KeyFilter,
    call: (client: InstalledClient, filters: ClientFilters) => unknown,
  ): unknown {
    const client = this.client;
    if (!client || this.writingClient || (!filter.key && !filter.where)) return undefined;
    const where = filter.where;
    const filters: ClientFilters = {
      queryKey: filter.key,
      exact: filter.exact,
      ...(where ? { predicate: (query: ClientQuery) => where(query.queryKey) } : {}),
    };
    return this.intoClient(() => call(client, filters));
  }

  /** The installed client's query of exactly `key`, if it holds one. */
  private clientQuery(key: QueryKey): ClientQuery | undefined {
    return this.client?.getQueryCache?.().find?.({ queryKey: key, exact: true });
  }

  /**
   * Whether the key's read runs in the client's query. Not when the client's
   * query is a `useInfiniteQuery`'s at rest: its fetch reads page by page with
   * the TS reader's options, so the read runs here and the value is copied.
   */
  private sharesRead(key: QueryKey): boolean {
    if (!this.client?.fetchQuery) return false;
    const query = this.clientQuery(key);
    const infinite =
      query?.queryType === 'infinite' ||
      (query?.options as { readonly getNextPageParam?: unknown } | undefined)?.getNextPageParam;
    return !infinite || query?.state?.fetchStatus === 'fetching';
  }

  /**
   * Reads the key in the client's query (`fetchQuery`, `staleTime: 0`): it
   * joins the client's read in flight, or starts one the client's readers
   * join. Rejects when `signal` aborts. A read the client cancels while this
   * cache still waits (a TS refetch superseding it, a reset) is joined again.
   */
  private async fetchVia(
    entry: Entry,
    fetch: QueryFetch<unknown>,
    signal: AbortSignal,
    retry: QueryRetryRule,
  ): Promise<unknown> {
    const client = this.client as InstalledClient & {
      fetchQuery(options: ClientFetchOptions): Promise<unknown>;
    };
    const via: NonNullable<Entry['via']> = { own: undefined };
    entry.via = via;
    let mine = true;
    // The read's own signal, so a TS reader leaving does not cancel a read this cache waits
    // on; later reads the client makes with it on its own take the client's signal.
    const queryFn = (context: { readonly signal?: AbortSignal }) => {
      if (!mine) return fetch(context.signal ?? new AbortController().signal);
      const own = new AbortController();
      via.own = own;
      return fetch(own.signal);
    };
    const options: ClientFetchOptions = {
      queryKey: entry.key,
      queryFn,
      retry,
      staleTime: 0,
      ...(entry.gcTime !== undefined ? { gcTime: entry.gcTime } : {}),
      ...(entry.persists ? {} : { meta: { persist: false } }),
    };
    try {
      for (let joins = 0; ; joins++) {
        const started = via.own;
        try {
          return await abortable(client.fetchQuery(options), signal);
        } catch (error) {
          if (signal.aborted || !isAbort(error) || joins >= 3) throw error;
          // The client dropped the request this cache started: nobody reads its answer.
          if (via.own && via.own !== started) via.own.abort();
        }
      }
    } finally {
      mine = false;
      if (entry.via === via) entry.via = undefined;
    }
  }

  /**
   * The fetch of the key's latest enabled reader, bound to the key; none while
   * unobserved or only disabled readers hold it (react-query's active query).
   */
  private readerFetch(entry: Entry): QueryFetch<unknown> | undefined {
    let fetch: QueryFetch<unknown> | undefined;
    for (const reader of entry.readers) if (reader.enabled) fetch = reader.fetch;
    return fetch;
  }

  private remember(entry: Entry): void {
    if (this.recording && !this.recording.snapshots.has(entry.hash)) {
      this.recording.snapshots.set(entry.hash, { key: entry.key, state: entry.state });
    }
  }

  private write(entry: Entry, state: QueryEntryState): void {
    entry.state = state;
    this.tell(entry);
  }

  private tell(entry: Entry): void {
    for (const listener of [...entry.listeners]) listener();
  }

  /**
   * Stops the key's read in flight and the request beside it. A read running
   * in the client's query is cancelled there too when the stop is `explicit`
   * (`cancel`, `remove`) or no TS reader of the key waits on it; else the
   * client's readers keep it, and its answer reaches the key.
   */
  private abort(entry: Entry, explicit = false): void {
    const beside = entry.beside;
    entry.beside = undefined;
    beside?.controller.abort();
    const via = entry.via;
    if (via) {
      entry.via = undefined;
      const client = this.client;
      if (client && (explicit || (this.clientQuery(entry.key)?.getObserversCount?.() ?? 0) === 0)) {
        this.intoClient(() => client.cancelQueries({ queryKey: entry.key, exact: true }));
        via.own?.abort();
      }
    }
    const controller = entry.controller;
    if (controller) {
      this.settle(entry);
      controller.abort();
    }
    if (controller && entry.state.fetching)
      this.write(entry, { ...entry.state, fetching: false, paused: false });
    else if (beside) this.tell(entry);
  }

  private settle(entry: Entry): void {
    entry.controller = undefined;
    entry.inFlight = undefined;
  }

  private scheduleGc(entry: Entry): void {
    if (entry.gcTimer !== undefined) clearTimeout(entry.gcTimer);
    const gcTime = entry.gcTime ?? this.defaults.gcTime ?? DEFAULT_GC;
    if (!Number.isFinite(gcTime)) return;
    entry.gcTimer = setTimeout(() => {
      entry.gcTimer = undefined;
      if (entry.observers === 0 && this.entries.get(entry.hash) === entry)
        this.entries.delete(entry.hash);
    }, gcTime);
    (entry.gcTimer as { unref?: () => void }).unref?.();
  }

  private toClient(key: QueryKey, data: unknown): void {
    const client = this.client;
    if (!client || this.writingClient || data === undefined) return;
    // A key that is not persisted: the client's query is made with the meta its persister reads.
    const unpersisted = this.entries.get(hashKey(key))?.persists === false;
    this.intoClient(() => {
      if (unpersisted)
        client.getQueryCache?.().build?.(client, { queryKey: key, meta: { persist: false } });
      return client.setQueryData(key, data);
    });
  }

  /** Runs `write` on the installed client, whose echo (events, wrapped calls) is not read back. */
  private intoClient<V>(write: () => V): V {
    const outer = this.writingClient;
    this.writingClient = true;
    try {
      return write();
    } finally {
      this.writingClient = outer;
    }
  }

  private tellMutations(): void {
    for (const listener of [...this.mutationListeners]) listener();
  }

  /** Reads stale, observed keys again when the app comes to the front or back online. */
  private connectFocus(): void {
    if (this.focusStop) return;
    this.focusStop = environment.subscribe((event) => {
      if (event !== 'focus' && event !== 'online') return;
      for (const listener of [...this.focusListeners]) listener();
    });
  }

  /** @internal Readers that refetch on focus (each knows its own `staleTime`). */
  readonly focusListeners = new Set<() => void>();
}

/** A react-query client's `defaultOptions.queries`, by Bloom's names: what its readers took. */
function clientDefaults(client: InstalledClient): QueryDefaults {
  const queries = client.getDefaultOptions?.().queries ?? {};
  const out: { -readonly [K in keyof QueryDefaults]: QueryDefaults[K] } = {};
  if (typeof queries.staleTime === 'number') out.staleTime = queries.staleTime;
  if (typeof queries.gcTime === 'number') out.gcTime = queries.gcTime;
  const retry = queries.retry;
  if (typeof retry === 'number') out.retry = retry;
  else if (typeof retry === 'boolean') out.retry = retry ? Number.POSITIVE_INFINITY : 0;
  else if (typeof retry === 'function')
    out.retry = retry as (failures: number, error: unknown) => boolean;
  if (typeof queries.refetchOnWindowFocus === 'boolean')
    out.refetchOnFocus = queries.refetchOnWindowFocus;
  return out;
}

/** A client's `invalidateQueries` filters' refetch, as `invalidate`'s scope. */
function refetchScope(filters: ClientFilters | undefined): RefetchScope {
  const type = filters?.refetchType ?? filters?.type ?? 'active';
  // `'inactive'` reads none of this cache's observed keys.
  return type === 'all' ? 'all' : type === 'none' || type === 'inactive' ? 'none' : 'active';
}

/** `promise`, or the abort's reason as soon as `signal` aborts. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/** The app's one cache: `QueryCache.shared` in Bloom. */
export const queryCache = new QueryCache();

// The app's client, connected as it started (`connectQueryClient`), installed as this loads.
bindQueryClient((client) => {
  if (client) queryCache.install(client);
  else queryCache.uninstall();
});

/** `true` for the error a cancelled fetch rejects with. */
export function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    ((error as { name?: string }).name === 'AbortError' ||
      (error as { name?: string }).name === 'CancelledError')
  );
}
