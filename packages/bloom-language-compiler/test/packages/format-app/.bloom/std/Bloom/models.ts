// The standard library's data primitives (`Data.bloom`), over Bloom's data layer
// (`@oxy.so/bloom-data`): a `@Model` type is an entity keyed by its unique field, plus one
// list of every id it holds (insertion order), both copied to SQLite on Android and iOS.
// Only `Data.bloom` sees this file, through its `extern module "./models"`.

import {
  type Entity,
  entity,
  type List,
  list,
  type EventSocket,
  setActiveStore,
  activeStore,
  Store,
  useEntities,
  useEntity,
  useListState,
  useList,
  action,
  source,
  type ListSource,
  type Persister,
  type InstalledClient,
  type KeyedQueryView,
  type OptimisticRecord,
  type PagedQueryView,
  type QueryCache,
  type QueryDefaults,
  type QueryKey,
} from '@oxy.so/bloom-data';
// The query engine from its own entry, not the root: loaded with the first screen that queries,
// never with the root every screen's records load (`@oxy.so/bloom-data/query`).
import {
  KeyedQueryObserver,
  PagedQueryObserver,
  queryCache,
  realtime,
  useKeyedQuery,
  usePagedQuery,
} from '@oxy.so/bloom-data/query';

declare const require: (id: string) => unknown;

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

function onNative(): boolean {
  return (globalThis as { navigator?: { product?: string } }).navigator?.product === 'ReactNative';
}

type SQLiteModule = { openDatabaseSync(name: string): unknown };
type SQLitePersisterModule = {
  sqlitePersister(
    open: () => unknown,
    remove?: () => Promise<void>,
    options?: { json?: boolean },
  ): Persister;
};
type Param = string | number | null;
/** The `sql…` functions of `extern native "BloomStorage"` (Storage.bloom), as its bridge exports them. */
type SqlBridge = {
  isAvailable(): boolean;
  sqlOpen(name: string): number;
  sqlExec(db: number, source: string): void;
  sqlRun(db: number, source: string, params: string): number;
  sqlAll(db: number, source: string, params: string): string;
  sqlClose(db: number): void;
  sqlDelete(name: string): void;
};

/**
 * The rows of `sqlAll`, framed by the Kotlin side (`Databases.rows`): `<columns>;`, the
 * names as `<length>:<name>`, then each cell as `s<length>:<text>`, `i<integer>;`,
 * `f<real>;` or `n`. Lengths count UTF-16 units, as both sides' strings do.
 */
export function decodeRows<T>(text: string): T[] {
  let at = text.indexOf(';');
  const count = Number(text.slice(0, at));
  at += 1;
  const names: string[] = [];
  for (let c = 0; c < count; c++) {
    const colon = text.indexOf(':', at);
    const length = Number(text.slice(at, colon));
    names.push(text.slice(colon + 1, colon + 1 + length));
    at = colon + 1 + length;
  }
  const rows: T[] = [];
  while (at < text.length) {
    const row: Record<string, unknown> = {};
    for (let c = 0; c < count; c++) {
      const tag = text.charCodeAt(at);
      if (tag === 110 /* n */) {
        row[names[c] as string] = null;
        at += 1;
      } else if (tag === 115 /* s */) {
        const colon = text.indexOf(':', at);
        const length = Number(text.slice(at + 1, colon));
        row[names[c] as string] = text.slice(colon + 1, colon + 1 + length);
        at = colon + 1 + length;
      } else {
        const end = text.indexOf(';', at);
        row[names[c] as string] = Number(text.slice(at + 1, end));
        at = end + 1;
      }
    }
    rows.push(row as T);
  }
  return rows;
}

/**
 * The database file `name` in Bloom's native storage module, with the part of expo-sqlite's
 * API the persister uses (`@oxy.so/bloom-data/sqlite`'s `SyncDatabase`). Every call is one
 * synchronous call on the JS thread; the asynchronous forms resolve with its result.
 */
export function nativeDatabase(bridge: SqlBridge, name: string) {
  let handle: number | undefined;
  const db = () => {
    if (handle === undefined) handle = bridge.sqlOpen(name);
    return handle;
  };
  const execSync = (source: string) => bridge.sqlExec(db(), source);
  const runSync = (source: string, ...params: Param[]) => ({
    changes: bridge.sqlRun(db(), source, JSON.stringify(params)),
  });
  const getAllSync = <T>(source: string, ...params: Param[]): T[] =>
    decodeRows<T>(bridge.sqlAll(db(), source, JSON.stringify(params)));
  return {
    execSync,
    runSync,
    getAllSync,
    execAsync: async (source: string) => execSync(source),
    runAsync: async (source: string, ...params: Param[]) => runSync(source, ...params),
    getAllAsync: async <T>(source: string, ...params: Param[]) => getAllSync<T>(source, ...params),
    async withTransactionAsync(task: () => Promise<void>) {
      execSync('BEGIN');
      try {
        await task();
      } catch (error) {
        execSync('ROLLBACK');
        throw error;
      }
      execSync('COMMIT');
    },
    async closeAsync() {
      if (handle !== undefined) bridge.sqlClose(handle);
      handle = undefined;
    },
    /** Deletes the file (closing it first). */
    async deleteAsync() {
      handle = undefined;
      bridge.sqlDelete(name);
    },
  };
}

/** Bloom's native storage module, when this build links it (a `bloom build` without `--with-expo`). */
function sqlBridge(): SqlBridge | undefined {
  try {
    const bridge = require('./NativeBloomStorageBridge') as SqlBridge;
    return bridge.isAvailable() ? bridge : undefined;
  } catch {
    return undefined;
  }
}

let opened = false;

/**
 * Opens the app's durable store once, before the first model registers: SQLite on
 * Android and iOS (`bloom-data.db`; Bloom's native storage module in a `bloom build`,
 * expo-sqlite with `--with-expo`), memory on the web and in tests. An app that opened
 * its own store first (one per account) keeps it.
 */
function ensureStore(): void {
  if (opened) return;
  opened = true;
  if (activeStore() || !onNative()) return;
  try {
    const { sqlitePersister } = require('@oxy.so/bloom-data/sqlite') as SQLitePersisterModule;
    const bridge = sqlBridge();
    if (bridge) {
      // Android's own SQLite has no JSON functions before API 34.
      const database = nativeDatabase(bridge, 'bloom-data.db');
      setActiveStore(
        new Store({
          persister: sqlitePersister(
            () => database,
            () => database.deleteAsync(),
            { json: false },
          ),
        }),
      );
      return;
    }
    const sqlite = require('expo-sqlite') as SQLiteModule;
    setActiveStore(
      new Store({
        persister: sqlitePersister(() => sqlite.openDatabaseSync('bloom-data.db')),
      }),
    );
  } catch (error) {
    console.warn(`Bloom: @Model records are kept in memory only (${String(error)})`);
  }
}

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
  ensureStore();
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

const loading = new WeakSet<object>();

/**
 * `@Query`: the model's records, filtered and sorted, re-rendered when one of them (or
 * the list) changes. The first read of a model also reads its durable copy.
 */
export function useModelQuery<T>(
  model: ModelHandle<T>,
  sort: string | undefined,
  reverse: boolean,
  filter: ((record: T) => boolean) | undefined,
): readonly T[] {
  if (!loading.has(model)) {
    loading.add(model);
    void model.all.load(ALL);
  }
  const ids = useListState(model.all, ALL)?.ids ?? [];
  const records = useEntities(model.entity, ids);
  let out = records.filter((r): r is T & object => r !== undefined) as T[];
  if (filter) out = out.filter(filter);
  if (sort !== undefined) out = [...out].sort(compareBy(sort, reverse));
  return out;
}

/** One record by key, re-rendered when it changes; `undefined` while none is held. */
export function useModelRecord<T>(model: ModelHandle<T>, id: string | undefined): T | undefined {
  return useEntity(model.entity, id);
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

/** `@Query(source)`: the source's records in its order, read from the server when due. */
export function useSourceQuery<T>(handle: SourceHandle<T>): readonly T[] {
  const view = useList(handle.source, handle.name);
  const records = useEntities(handle.model.entity, view.ids);
  return records.filter((r): r is T & object => r !== undefined);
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
    handle: view.handle,
  };
}

const ms = (value: number | undefined): number | undefined => value;

export function queryCacheShared(): QueryCache {
  return queryCache;
}

export function useKeyedQueryState<T>(
  key: QueryKey,
  fetch: (signal: AbortSignal) => Promise<T>,
  enabled: boolean,
  staleMs: number | undefined,
  gcMs: number | undefined,
  retry: number | undefined,
  intervalMs: number | undefined,
  refetchOnFocus: boolean,
  keepsPrevious: boolean,
  placeholder:
    | ((previous: T | undefined, previousKey: QueryKey | undefined) => T | undefined)
    | undefined,
  persists: boolean,
): QueryStateValue<T> {
  return stateOf(
    useKeyedQuery<T>({
      key,
      fetch,
      enabled,
      staleTime: ms(staleMs),
      gcTime: ms(gcMs),
      retry,
      refetchInterval: ms(intervalMs),
      refetchOnFocus,
      keepsPrevious,
      placeholder,
      persists,
    }),
  );
}

export function useSelectedQueryState<R, T>(
  key: QueryKey,
  fetch: (signal: AbortSignal) => Promise<R>,
  select: (raw: R) => T,
  enabled: boolean,
  staleMs: number | undefined,
  gcMs: number | undefined,
  retry: number | undefined,
  intervalMs: number | undefined,
  refetchOnFocus: boolean,
  keepsPrevious: boolean,
  persists: boolean,
): QueryStateValue<T> {
  return stateOf(
    useKeyedQuery<R, T>({
      key,
      fetch,
      select,
      enabled,
      staleTime: ms(staleMs),
      gcTime: ms(gcMs),
      retry,
      refetchInterval: ms(intervalMs),
      refetchOnFocus,
      keepsPrevious,
      persists,
    }),
  );
}

export function usePagedQueryState<T, P>(
  key: QueryKey,
  fetch: (page: P, signal: AbortSignal) => Promise<T>,
  initialPage: P,
  nextPage: (last: T, pages: readonly T[], lastParam: P, params: readonly P[]) => P | undefined,
  enabled: boolean,
  staleMs: number | undefined,
  gcMs: number | undefined,
  retry: number | undefined,
  refetchOnFocus: boolean,
  persists: boolean,
): PagedQueryStateValue<T> {
  const view: PagedQueryView<T, P> = usePagedQuery<T, P>({
    key,
    fetch,
    initialPage,
    nextPage,
    enabled,
    staleTime: ms(staleMs),
    gcTime: ms(gcMs),
    retry,
    refetchOnFocus,
    persists,
  });
  return pagedStateOf(view);
}

// ---- keyed queries with no React: the DOM renderer's readers -----------------------
//
// One per `use…QueryState` above, the same arguments and an `onChange`: the DOM renderer lowers a
// view's query member to `$observe(() => args, (args, onChange) => …Observe(...args, onChange))`,
// calls `update(...args)` when what they read changes, `dispose()` when the view leaves, and reads
// `view()` when told. The observers are bloom-data's, the React hooks' own.

/** A query read with no renderer: its state now, new arguments, and the end of the read. */
export interface QueryObservation<S, A extends unknown[]> {
  view(): S;
  update(...args: A): void;
  dispose(): void;
}

function observation<
  S,
  A extends unknown[],
  O extends { subscribe(l: () => void): () => void; sync(): void; dispose(): void },
>(
  observer: O,
  setArgs: (...args: A) => void,
  view: () => S,
  onChange: () => void,
): QueryObservation<S, A> {
  const stop = observer.subscribe(onChange);
  observer.sync();
  return {
    view,
    update: (...args: A) => {
      setArgs(...args);
      observer.sync();
    },
    dispose: () => {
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
): void {
  const defaults: { -readonly [K in keyof QueryDefaults]: QueryDefaults[K] } = {};
  if (staleMs !== undefined) defaults.staleTime = staleMs;
  if (gcMs !== undefined) defaults.gcTime = gcMs;
  const rule = retryIf ?? retry;
  if (rule !== undefined) defaults.retry = rule as QueryDefaults['retry'];
  if (refetchOnFocus !== undefined) defaults.refetchOnFocus = refetchOnFocus;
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
