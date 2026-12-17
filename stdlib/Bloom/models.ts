// The standard library's data primitives (`Data.bloom`), over Bloom's data layer (`./data`, plain
// TypeScript with no renderer): a `@Model` type is an entity keyed by its unique field, plus one list
// of every id it holds (insertion order). The web keeps them in memory (an app that wants them on disk
// opens its own store, `setActiveStore`); Android's are the Kotlin runtime's (`runtime/android`).
// Only `Data.bloom` sees this file, through its `extern module "./models"`.

import { watchScreenFocus } from '@oxy.so/bloom-language/dom';
import { action } from './data/action';
import { type Entity, entity, type List, list } from './data/entity';
import { type EventSocket, realtime } from './data/realtime';
import { type ListSource, source } from './data/source';
import {
  type InstalledClient,
  type OptimisticRecord,
  type QueryCache,
  type QueryDefaults,
  type QueryKey,
  queryCache,
} from './data/query';
import {
  KeyedQueryObserver,
  type KeyedQueryView,
  PagedQueryObserver,
  type PagedQueryView,
} from './data/query-observer';

export type { EventSocket };

/** The key of the list of every record a model holds. */
const ALL = 'all';

/** A `@Model` type's records: its entity and the list of every id. */
export type ModelHandle<T> = {
  readonly name: string;
  readonly key: string;
  readonly entity: Entity<T & object>;
  readonly all: List;
  /** Whether the index (`all`) is persisted: read back before its first change. */
  readonly persist?: boolean;
};

/**
 * Registers the model `name`, keyed by its field `key`. `encode`/`decode` (a `Codable` model's,
 * from its codec) are what a runtime that keeps records as text uses; the web's persister keeps
 * them as JSON values already, so they are unused here.
 */
export function modelRegister<T>(
  name: string,
  field: PropertyKey | readonly string[],
  persist: boolean,
  _encode?: ((value: T) => string) | null,
  _decode?: ((text: string) => T | undefined) | null,
): ModelHandle<T> {
  const key = keyName(field) ?? '';
  const records = entity<T & object>(name, {
    id: (record) => {
      const id = fieldAt(record, key);
      return id === undefined || id === null ? undefined : String(id);
    },
    persist,
    expires: false,
  });
  const all = list(`${name}.all`, { of: records, persist });
  return { name, key, entity: records, all, persist };
}

function idOf<T>(model: ModelHandle<T>, record: T): string {
  return String((record as Record<string, unknown>)[model.key]);
}

export function modelGet<T>(model: ModelHandle<T>, id: string): T | undefined {
  return model.entity.get(id);
}

/**
 * Changes the model's index (`all`) once it holds its stored ids: a persisted index not read
 * yet is read first (a first insert on a cold start would otherwise replace it with its own
 * ids, and the next launch would list only those).
 */
function changeAll<T>(model: ModelHandle<T>, change: () => void): void {
  const apply = () => {
    if (!model.all.get(ALL)) {
      model.all.set(ALL, () => ({
        ids: [],
        extra: undefined,
        next: undefined,
        hasMore: false,
        visited: [],
        updatedAt: 0,
        origin: 'local',
      }));
    }
    change();
  };
  if (model.all.get(ALL) || !model.persist) {
    apply();
    return;
  }
  void model.all.load(ALL).then(apply, apply);
}

/** Lists `ids` in the model's index, once each. */
function joinAll<T>(model: ModelHandle<T>, ids: readonly string[]): void {
  if (ids.length > 0) changeAll(model, () => model.all.insert(ALL, ids));
}

/** Stores `records` (replacing held ones with the same key), each listed once. */
export function modelInsert<T>(model: ModelHandle<T>, records: readonly T[]): void {
  model.entity.put(records as readonly (T & object)[]);
  joinAll(
    model,
    records.map((r) => idOf(model, r)),
  );
}

export function modelUpdate<T>(
  model: ModelHandle<T>,
  id: string,
  change: (current: T) => T,
): boolean {
  return model.entity.update(id, (current) => change(current) as T & object);
}

export function modelDelete<T>(model: ModelHandle<T>, id: string): boolean {
  changeAll(model, () => model.all.remove(ALL, [id]));
  return model.entity.remove(id);
}

/** Every held record, in insertion order. */
export function modelAll<T>(model: ModelHandle<T>): readonly T[] {
  const ids = model.all.get(ALL)?.ids ?? [];
  return ids.map((id) => model.entity.get(id)).filter((r): r is T & object => r !== undefined);
}

/** Reads the model's records from the durable copy (once, at a screen's open). */
export async function modelLoad<T>(model: ModelHandle<T>): Promise<void> {
  await model.all.load(ALL);
}

/** Sort keys: numbers, strings, booleans, a `Date` (a JS `Date`), or a struct of one number (`Duration`). */
function sortValue(value: unknown): unknown {
  if (value instanceof Date) return value.getTime();
  if (value !== null && typeof value === 'object') {
    const fields = Object.values(value as Record<string, unknown>);
    if (fields.length === 1 && typeof fields[0] === 'number') return fields[0];
  }
  return value;
}

export function compareBy(key: string, reverse: boolean): (a: unknown, b: unknown) => number {
  return (a, b) => {
    const x = sortValue(fieldAt(a, key)) as number | string;
    const y = sortValue(fieldAt(b, key)) as number | string;
    const order = x < y ? -1 : x > y ? 1 : 0;
    return reverse ? -order : order;
  };
}

/**
 * The hooks `@Query` lowered onto for a renderer that draws again on a change (Android's Compose
 * reads the Kotlin runtime's). The web's views are drawn once over signals and read a query through
 * an observation (`keyedQueryObserve` below, under the runtime's `$observe`); a hook called there
 * says so instead of returning a value that never changes.
 */
function webHasNoHook(name: string): never {
  throw new Error(
    `Bloom: ${name} draws again on a change, which a web view does not: the web reads a query through an observation (\`observeKeyedQuery\`)`,
  );
}

/** `@Query`'s records of a model, filtered and sorted: Android's (see {@link webHasNoHook}). */
export function useModelQuery<T>(
  _model: ModelHandle<T>,
  _sort: string | undefined,
  _reverse: boolean,
  _filter: ((record: T) => boolean) | undefined,
): readonly T[] {
  return webHasNoHook('@Query of a model');
}

/** One record by key: Android's (see {@link webHasNoHook}). */
export function useModelRecord<T>(_model: ModelHandle<T>, _id: string | undefined): T | undefined {
  return webHasNoHook('@Query of a record');
}

// ---- sources ------------------------------------------------------------------

/** What a source's load returns: a page of records and the next page's cursor. */
export type SourcePageValue<T> = {
  readonly items: readonly T[];
  readonly next: string | undefined;
};

export type SourceHandle<T> = {
  readonly model: ModelHandle<T>;
  readonly name: string;
  readonly source: ListSource<[name: string], undefined>;
};

/** A server list of `model`'s records, one page per `load(cursor)`, kept on disk too. */
export function sourceMake<T>(
  model: ModelHandle<T>,
  name: string,
  load: (cursor: string | undefined, signal: AbortSignal) => Promise<SourcePageValue<T>>,
): SourceHandle<T> {
  const pages = list<undefined>(`${model.name}.${name}`, { of: model.entity, persist: true });
  const made = source(pages, {
    key: (key: string) => key,
    load: async ({ cursor, signal }, _key: string) => {
      const page = await load(cursor, signal);
      // A page's records are the model's too: `model.all` (an `@Query` of the model) lists them,
      // as an insert does, in the index's order, not the page's.
      joinAll(
        model,
        page.items.map((r) => idOf(model, r)),
      );
      return { items: page.items as readonly (T & object)[], next: page.next ?? null };
    },
  });
  return { model, name, source: made };
}

export function sourceRefresh<T>(handle: SourceHandle<T>): Promise<void> {
  return handle.source.refresh(handle.name);
}

export function sourceMore<T>(handle: SourceHandle<T>): Promise<void> {
  return handle.source.more(handle.name);
}

/** `@Query(source)`: Android's (see {@link webHasNoHook}). */
export function useSourceQuery<T>(_handle: SourceHandle<T>): readonly T[] {
  return webHasNoHook('@Query of a source');
}

// ---- actions ------------------------------------------------------------------

/** An optimistic change and the server call that settles it (or rolls it back). */
export function actionMake<A, R>(
  name: string,
  optimistic: ((argument: A) => void) | undefined,
  perform: (argument: A) => Promise<R>,
): (argument: A) => Promise<R | undefined> {
  return action<[A], R>({ name, optimistic, run: perform });
}

/** A call of the action that gives its result or throws (its rollback done): `Mutation.make`'s. */
export async function actionCall<A, R>(
  run: (argument: A) => Promise<R | undefined>,
  argument: A,
): Promise<R> {
  return (await run(argument)) as R;
}

// ---- keyed queries ----------------------------------------------------------------

/** `QueryState<T>` as Bloom declares it. */
type QueryStateValue<T> = {
  readonly value: T | undefined;
  readonly isLoading: boolean;
  readonly isStale: boolean;
  readonly updatedAt: Date | undefined;
  readonly isFetching: boolean;
  readonly isRefetching: boolean;
  readonly error: Error | undefined;
  readonly isPlaceholder: boolean;
  readonly isPaused: boolean;
  readonly handle: unknown;
};

/** `PagedQueryState<T>` as Bloom declares it. */
type PagedQueryStateValue<T> = Omit<QueryStateValue<T>, 'value'> & {
  readonly pages: readonly T[];
  readonly pageParams: readonly unknown[];
  readonly hasMore: boolean;
  readonly isLoadingMore: boolean;
};

function stateOf<T>(view: KeyedQueryView<T>): QueryStateValue<T> {
  return {
    value: view.value,
    isLoading: view.isLoading,
    isStale: view.isStale,
    updatedAt: view.updatedAt,
    isFetching: view.isFetching,
    isRefetching: view.isRefetching,
    error: view.error === undefined || view.error === null ? undefined : (view.error as Error),
    isPlaceholder: view.isPlaceholder,
    isPaused: view.isPaused,
    handle: view.handle,
  };
}

export function queryCacheShared(): QueryCache {
  return queryCache;
}

export function useKeyedQueryState<T>(
  _key: QueryKey,
  _fetch: (signal: AbortSignal) => Promise<T>,
  _enabled: boolean,
  _staleMs: number | undefined,
  _gcMs: number | undefined,
  _retry: number | undefined,
  _intervalMs: number | undefined,
  _refetchOnFocus: boolean,
  _refetchOnScreenFocus: boolean,
  _keepsPrevious: boolean,
  _placeholder:
    | ((previous: T | undefined, previousKey: QueryKey | undefined) => T | undefined)
    | undefined,
  _persists: boolean,
): QueryStateValue<T> {
  return webHasNoHook('@Query(key:)');
}

export function useSelectedQueryState<R, T>(
  _key: QueryKey,
  _fetch: (signal: AbortSignal) => Promise<R>,
  _select: (raw: R) => T,
  _enabled: boolean,
  _staleMs: number | undefined,
  _gcMs: number | undefined,
  _retry: number | undefined,
  _intervalMs: number | undefined,
  _refetchOnFocus: boolean,
  _refetchOnScreenFocus: boolean,
  _keepsPrevious: boolean,
  _persists: boolean,
): QueryStateValue<T> {
  return webHasNoHook('@Query(key:select:)');
}

export function usePagedQueryState<T, P>(
  _key: QueryKey,
  _fetch: (page: P, signal: AbortSignal) => Promise<T>,
  _initialPage: P,
  _nextPage: (last: T, pages: readonly T[], lastParam: P, params: readonly P[]) => P | undefined,
  _enabled: boolean,
  _staleMs: number | undefined,
  _gcMs: number | undefined,
  _retry: number | undefined,
  _refetchOnFocus: boolean,
  _refetchOnScreenFocus: boolean,
  _persists: boolean,
): PagedQueryStateValue<T> {
  return webHasNoHook('@PagedQuery');
}

// ---- keyed queries: the DOM renderer's readers ----------------------------------------
//
// One per `use…QueryState` above, the same arguments and an `onChange`: the DOM renderer lowers a
// view's query member to `$observe(() => args, (args, onChange) => …Observe(...args, onChange))`,
// calls `update(...args)` when what they read changes, `dispose()` when the view leaves, and reads
// `view()` when told. The observers are the data layer's (`./data/query-observer`).

/** A query read with no renderer: its state now, new arguments, and the end of the read. */
export interface QueryObservation<S, A extends unknown[]> {
  view(): S;
  update(...args: A): void;
  dispose(): void;
}

function observation<
  S,
  A extends unknown[],
  O extends {
    subscribe(l: () => void): () => void;
    sync(): void;
    dispose(): void;
    readonly refetchesOnScreenFocus: boolean;
    screenFocused(): void;
  },
>(
  observer: O,
  setArgs: (...args: A) => void,
  view: () => S,
  onChange: () => void,
): QueryObservation<S, A> {
  const stop = observer.subscribe(onChange);
  observer.sync();
  // `refetchOnScreenFocus`: the screen the view is drawn in, in front again (never its first appearance), tells the reader.
  let screen: (() => void) | undefined;
  const watchScreen = () => {
    if (observer.refetchesOnScreenFocus === (screen !== undefined)) return;
    if (screen) {
      screen();
      screen = undefined;
    } else screen = watchScreenFocus(() => observer.screenFocused(), false);
  };
  watchScreen();
  return {
    view,
    update: (...args: A) => {
      setArgs(...args);
      observer.sync();
      watchScreen();
    },
    dispose: () => {
      screen?.();
      screen = undefined;
      stop();
      observer.dispose();
    },
  };
}

type KeyedArgs<T> = Parameters<typeof useKeyedQueryState<T>>;

function keyedOptions<T>(
  ...[
    key,
    fetch,
    enabled,
    staleMs,
    gcMs,
    retry,
    intervalMs,
    refetchOnFocus,
    refetchOnScreenFocus,
    keepsPrevious,
    placeholder,
    persists,
  ]: KeyedArgs<T>
) {
  return {
    key,
    fetch,
    enabled,
    staleTime: staleMs,
    gcTime: gcMs,
    retry,
    refetchInterval: intervalMs,
    refetchOnFocus,
    refetchOnScreenFocus,
    keepsPrevious,
    placeholder,
    persists,
  };
}

export function keyedQueryObserve<T>(
  ...args: [...KeyedArgs<T>, onChange: () => void]
): QueryObservation<QueryStateValue<T>, KeyedArgs<T>> {
  const onChange = args.pop() as () => void;
  const observer = new KeyedQueryObserver<T>(keyedOptions(...(args as unknown as KeyedArgs<T>)));
  return observation(
    observer,
    (...next: KeyedArgs<T>) => observer.setOptions(keyedOptions(...next)),
    () => stateOf(observer.view()),
    onChange,
  );
}

type SelectedArgs<R, T> = Parameters<typeof useSelectedQueryState<R, T>>;

function selectedOptions<R, T>(
  ...[
    key,
    fetch,
    select,
    enabled,
    staleMs,
    gcMs,
    retry,
    intervalMs,
    refetchOnFocus,
    refetchOnScreenFocus,
    keepsPrevious,
    persists,
  ]: SelectedArgs<R, T>
) {
  return {
    key,
    fetch,
    select,
    enabled,
    staleTime: staleMs,
    gcTime: gcMs,
    retry,
    refetchInterval: intervalMs,
    refetchOnFocus,
    refetchOnScreenFocus,
    keepsPrevious,
    persists,
  };
}

export function selectedQueryObserve<R, T>(
  ...args: [...SelectedArgs<R, T>, onChange: () => void]
): QueryObservation<QueryStateValue<T>, SelectedArgs<R, T>> {
  const onChange = args.pop() as () => void;
  const observer = new KeyedQueryObserver<R, T>(
    selectedOptions(...(args as unknown as SelectedArgs<R, T>)),
  );
  return observation(
    observer,
    (...next: SelectedArgs<R, T>) => observer.setOptions(selectedOptions(...next)),
    () => stateOf(observer.view()),
    onChange,
  );
}

type PagedArgs<T, P> = Parameters<typeof usePagedQueryState<T, P>>;

function pagedOptions<T, P>(
  ...[
    key,
    fetch,
    initialPage,
    nextPage,
    enabled,
    staleMs,
    gcMs,
    retry,
    refetchOnFocus,
    refetchOnScreenFocus,
    persists,
  ]: PagedArgs<T, P>
) {
  return {
    key,
    fetch,
    initialPage,
    nextPage,
    enabled,
    staleTime: staleMs,
    gcTime: gcMs,
    retry,
    refetchOnFocus,
    refetchOnScreenFocus,
    persists,
  };
}

function pagedStateOf<T, P>(view: PagedQueryView<T, P>): PagedQueryStateValue<T> {
  const { value: _value, ...state } = stateOf(view);
  return {
    ...state,
    pages: view.pages,
    pageParams: view.pageParams,
    hasMore: view.hasMore,
    isLoadingMore: view.isLoadingMore,
    handle: view.handle,
  };
}

export function pagedQueryObserve<T, P>(
  ...args: [...PagedArgs<T, P>, onChange: () => void]
): QueryObservation<PagedQueryStateValue<T>, PagedArgs<T, P>> {
  const onChange = args.pop() as () => void;
  const observer = new PagedQueryObserver<T, P>(
    pagedOptions(...(args as unknown as PagedArgs<T, P>)),
  );
  return observation(
    observer,
    (...next: PagedArgs<T, P>) => observer.setOptions(pagedOptions(...next)),
    () => pagedStateOf(observer.view()),
    onChange,
  );
}

/** `observeKeyedQuery(…, reusing:)`: the observation reads the new arguments. */
export function keyedQueryReobserve<T>(
  observation: QueryObservation<QueryStateValue<T>, KeyedArgs<T>>,
  ...args: KeyedArgs<T>
): void {
  observation.update(...args);
}

/** `observeSelectedQuery(…, reusing:)`: the observation reads the new arguments. */
export function selectedQueryReobserve<R, T>(
  observation: QueryObservation<QueryStateValue<T>, SelectedArgs<R, T>>,
  ...args: SelectedArgs<R, T>
): void {
  observation.update(...args);
}

/** `observePagedQuery(…, reusing:)`: the observation reads the new arguments. */
export function pagedQueryReobserve<T, P>(
  observation: QueryObservation<PagedQueryStateValue<T>, PagedArgs<T, P>>,
  ...args: PagedArgs<T, P>
): void {
  observation.update(...args);
}

/** `QueryObservation.state()`. */
export function queryObservationState<S>(observation: QueryObservation<S, never[]>): S {
  return observation.view();
}

/** `QueryObservation.dispose()`. */
export function queryObservationDispose(observation: QueryObservation<unknown, never[]>): void {
  observation.dispose();
}

export async function queryRefetch(handle: unknown): Promise<void> {
  await (handle as { refetch(): Promise<unknown> }).refetch();
}

export async function queryLoadMore(handle: unknown): Promise<void> {
  await (handle as { loadMore(): Promise<unknown> }).loadMore();
}

export function queryGet<T>(cache: QueryCache, key: QueryKey): T | undefined {
  return cache.get<T>(key);
}

export function querySet<T>(cache: QueryCache, key: QueryKey, value: T): void {
  // A function value is held as it is, not called as an updater.
  cache.set<T>(key, () => value);
}

export function queryUpdate<T>(
  cache: QueryCache,
  key: QueryKey,
  change: (old: T | undefined) => T | undefined,
): void {
  cache.set<T>(key, change);
}

export function queryUpdateWhere<T>(
  cache: QueryCache,
  matches: (key: QueryKey) => boolean,
  change: (old: T) => T | undefined,
): void {
  cache.updateWhere<T>(matches, change);
}

export function queryInvalidate(
  cache: QueryCache,
  key: QueryKey | undefined,
  exact: boolean,
  matches: ((key: QueryKey) => boolean) | undefined,
  refetch: string,
): void {
  cache.invalidate({ key, exact, where: matches }, refetch as 'active' | 'all' | 'none');
}

export function queryRefetchKeys(cache: QueryCache, key: QueryKey): Promise<void> {
  return cache.refetch({ key });
}

export function queryCancel(cache: QueryCache, key: QueryKey): void {
  cache.cancel({ key });
}

export function queryRemove(cache: QueryCache, key: QueryKey): void {
  cache.remove({ key });
}

export function queryFetch<T>(
  cache: QueryCache,
  key: QueryKey,
  fetch: (signal: AbortSignal) => Promise<T>,
  staleMs: number | undefined,
  retry: number | undefined,
  persists: boolean,
): Promise<T> {
  return cache.fetch({ key, fetch, staleTime: staleMs, retry, persists });
}

export function queryPrefetch<T>(
  cache: QueryCache,
  key: QueryKey,
  fetch: (signal: AbortSignal) => Promise<T>,
  staleMs: number | undefined,
  retry: number | undefined,
  persists: boolean,
): Promise<void> {
  return cache.prefetch({ key, fetch, staleTime: staleMs, retry, persists });
}

export function queryPending<A>(cache: QueryCache, key: QueryKey): A[] {
  return cache.pending(key) as A[];
}

export function queryInstall(cache: QueryCache, client: unknown): void {
  cache.install(client as InstalledClient);
}

/** `QueryCache.configure(…)`: the defaults given, a `retryIf` rule over a retry count. */
export function queryConfigure(
  cache: QueryCache,
  staleMs: number | undefined,
  gcMs: number | undefined,
  retry: number | undefined,
  retryIf: ((failures: number, error: Error) => boolean) | undefined,
  refetchOnFocus: boolean | undefined,
  pausesOffline: boolean | undefined,
): void {
  const defaults: { -readonly [K in keyof QueryDefaults]: QueryDefaults[K] } = {};
  if (staleMs !== undefined) defaults.staleTime = staleMs;
  if (gcMs !== undefined) defaults.gcTime = gcMs;
  const rule = retryIf ?? retry;
  if (rule !== undefined) defaults.retry = rule as QueryDefaults['retry'];
  if (refetchOnFocus !== undefined) defaults.refetchOnFocus = refetchOnFocus;
  if (pausesOffline !== undefined) defaults.pausesOffline = pausesOffline;
  cache.configure(defaults);
}

export function queryMutationStarted<A>(cache: QueryCache, key: QueryKey, input: A): () => void {
  return cache.mutationStarted(key, input);
}

export function queryOptimistic(cache: QueryCache, change: () => void): OptimisticRecord {
  return cache.optimistic(change);
}

export function queryRollback(cache: QueryCache, record: OptimisticRecord): void {
  cache.rollback(record);
}

// ---- realtime -----------------------------------------------------------------

/** Writes a socket's events into the models, batched per frame. Returns the unsubscribe. */
export function realtimeListen(
  socket: EventSocket,
  handlers: Readonly<Record<string, (payload: unknown) => void>>,
): () => void {
  return realtime(socket, handlers);
}

/** A key path's field name (a key path is its name at runtime), or a nested key path's names
 * joined by `.` (`["author", "name"]` is `author.name`: a Bloom field's name has no `.`). */
export function keyName(path: PropertyKey | readonly string[] | undefined): string | undefined {
  if (path === undefined) return undefined;
  return typeof path === 'object' ? path.join('.') : String(path);
}

/** The value `key` (a {@link keyName}) names in `record`, read through each name. */
export function fieldAt(record: unknown, key: string): unknown {
  let at = record;
  for (const name of key.split('.'))
    at = at == null ? undefined : (at as Record<string, unknown>)[name];
  return at;
}
