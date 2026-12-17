/**
 * @jest-environment node
 *
 * The data layer's conformance across backends: each crates/native/tests/data/<name>.scenario
 * drives Data.bloom's runtime one command a line, and <name>.out is what it prints. This runner
 * interprets them over the standard library's data layer (stdlib/Bloom/data and models.ts, the reference: with
 * UPDATE_DATA_CONFORMANCE=1 it writes the .out files); the Kotlin runtime's runner
 * (crates/native/tests/jvm/DataConformance.kt, scripts/data-conformance.sh) must print them exactly.
 *
 * Time is virtual on both sides and starts at 1000000 ms. Every command is followed by a settle
 * (the promise jobs, or the coroutines dispatched, until none is left); `advance <ms>` fires the
 * timers due in order, settling after each. Values and keys are JSON with no spaces.
 *
 * - `fetcher <name> manual|value <v>|fail <message>|counter <prefix>|failthen <n> <v>`: a fetch;
 *   each call prints `call <name> #<n>` (and ` page=<p>`). A manual call waits for
 *   `resolve <name> <v>` or `reject <name> <message>` (the oldest open call) and ends cancelled
 *   when its signal fires, as `fetch` does. `calls <name>` lists its calls, aborted and open.
 * - `observe <id> <key> <fetcher> [options]`, `options <id> …` (new options, then `sync`),
 *   `view <id>`, `drop <id>` (unsubscribe, dispose). Options: `stale=`, `gc=`, `retry=`,
 *   `interval=`, `focus=false`, `screen=true` (`refetchOnScreenFocus`), `enabled=false`, `keep`,
 *   `select=count|first`, `placeholder=<v>`. `screen <id>`: the screen showing it is in front again.
 * - `paged <id> <key> <fetcher> last=<n> [options]` (pages numbered from 0), `more <op> <id>`,
 *   `refetch <op> <id>`.
 * - `updatewhere <prefix> (merge <object>|none)`: `update(where:)` of the keys starting with
 *   `<prefix>`, merging `<object>` into each value.
 * - `get|set|update (append <v>|none)|invalidate [exact] [refetch=all|none]|cancel|remove|holds|hash <key>`,
 *   `prefix <key> <prefix>`, `capture <key>` / `same <key>` (identity of the value held).
 * - `fetch|prefetch <op> <key> <fetcher> [stale=] [retry=]`, `refetchkeys <op> <key>`,
 *   `mutate <op> <key> <input> <fetcher> [optimistic=<key>:<v>] [optimisticwhere=<prefix>:<object>]`
 *   (Data.bloom's `Mutation`; the second merges `<object>` by `update(where:)`),
 *   `pendingargs <key>`, `await <op>`.
 * - `advance <ms>`, `focus`, `blur`, `online`, `offline`; `configure pausesOffline=true|false` (`QueryCache.configure`:
 *   a read waits while offline, its view ` paused`).
 * - `@Model` stores (models.ts's externs): `persister <name>` (a durable copy in memory, kept across
 *   stores), `store <name> [<persister>]` (a new store, made the active one), `closestore <name>`,
 *   `flushstore <op> <name>`, `stored <persister>`, `model <id> <Name> <keyField> persist|memory`,
 *   `insert <id> <records>`, `record <id> <key>`, `change <id> <key> <fields>` (an update merging
 *   them), `delete <id> <key>`, `all <id>`, `sorted <id> <field> forward|reverse`, `keyname <field>|none`,
 *   `action <op> <id> <key> <fields> <fetcher>` (`Mutation.make`'s action, its optimistic change
 *   merging the fields).
 * - Sources: `source <id> <model> <name> <fetcher>` (each answer a page `{"items":[…],"next":…}`),
 *   `refreshsource <op> <id>`, `moresource <op> <id>`, `sourceids <id>`.
 * - Realtime: `socket <name>`, `listen <id> <socket> <event> <model>` (each payload inserted),
 *   `emit <socket> <event> <payload>`, `unlisten <id>`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import { environment } from '../../stdlib/Bloom/data/environment';
import type {
  PersistBatch,
  Persister,
  StoredList,
  StoredRecord,
} from '../../stdlib/Bloom/data/persist';
import { hashKey, keyStartsWith, queryCache } from '../../stdlib/Bloom/data/query';
import { KeyedQueryObserver, PagedQueryObserver } from '../../stdlib/Bloom/data/query-observer';
import { setActiveStore } from '../../stdlib/Bloom/data/root';
import { Store } from '../../stdlib/Bloom/data/store';

import {
  actionCall,
  actionMake,
  compareBy,
  keyName,
  type ModelHandle,
  modelAll,
  modelDelete,
  modelGet,
  modelInsert,
  modelRegister,
  modelUpdate,
  queryCancel,
  queryFetch,
  queryGet,
  queryInvalidate,
  queryMutationStarted,
  queryOptimistic,
  queryPending,
  queryPrefetch,
  queryRefetchKeys,
  queryRemove,
  queryRollback,
  querySet,
  queryUpdate,
  queryUpdateWhere,
  realtimeListen,
  type SourceHandle,
  sourceMake,
  sourceMore,
  sourceRefresh,
} from '../../stdlib/Bloom/models';

const DIR = path.join(__dirname, '../crates/native/tests/data');
const T0 = 1_000_000;

type Key = unknown[];
type Fetch = (signal: AbortSignal, page?: unknown) => Promise<unknown>;

interface Call {
  readonly n: number;
  readonly signal: AbortSignal;
  open: boolean;
  resolve(value: unknown): void;
  reject(error: unknown): void;
}

class Fetcher {
  readonly calls: Call[] = [];
  constructor(
    readonly name: string,
    readonly mode: string,
    readonly args: string[],
    readonly print: (line: string) => void,
  ) {}

  readonly fetch: Fetch = (signal, page) => {
    const n = this.calls.length + 1;
    this.print(`call ${this.name} #${n}${page === undefined ? '' : ` page=${show(page)}`}`);
    const call: Call = { n, signal, open: false, resolve: () => {}, reject: () => {} };
    this.calls.push(call);
    switch (this.mode) {
      case 'value':
        return Promise.resolve(JSON.parse(this.args[0] as string));
      case 'fail':
        return Promise.reject(new Error(this.args[0]));
      case 'counter':
        return Promise.resolve(`${this.args[0]}${n}`);
      case 'failthen':
        return n <= Number(this.args[0])
          ? Promise.reject(new Error('down'))
          : Promise.resolve(JSON.parse(this.args[1] as string));
      default:
        return new Promise((resolve, reject) => {
          call.open = true;
          call.resolve = resolve;
          call.reject = reject;
          signal.addEventListener('abort', () => {
            if (!call.open) return;
            call.open = false;
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        });
    }
  };

  oldest(): Call | undefined {
    return this.calls.find((c) => c.open);
  }
}

function show(value: unknown): string {
  return value === undefined || value === null ? 'none' : JSON.stringify(value);
}

function outcome(error: unknown): string {
  const name = (error as { name?: string } | null)?.name;
  return name === 'AbortError' || name === 'CancelledError'
    ? 'cancelled'
    : `error ${(error as Error).message}`;
}

type Op = { status: string };

/** A durable copy kept in memory: what one store writes, the next reads (as a relaunch would). */
class MemoryPersister implements Persister {
  readonly records = new Map<string, string>();
  readonly lists = new Map<string, { ids: readonly string[]; json: string }>();
  async open() {}
  async readRecords(type: string, ids: readonly string[]): Promise<ReadonlyArray<StoredRecord>> {
    return ids.flatMap((id) => {
      const json = this.records.get(`${type}/${id}`);
      return json === undefined ? [] : [{ id, json }];
    });
  }
  async readList(type: string, key: string, recordType: string): Promise<StoredList | null> {
    const stored = this.lists.get(`${type}/${key}`);
    if (!stored) return null;
    return { ...stored, records: await this.readRecords(recordType, stored.ids) };
  }
  async write(batch: PersistBatch) {
    for (const r of batch.records) {
      if (r.json === null) this.records.delete(`${r.type}/${r.id}`);
      else this.records.set(`${r.type}/${r.id}`, r.json);
    }
    for (const l of batch.lists) {
      if (l.ids === null || l.json === null) this.lists.delete(`${l.type}/${l.key}`);
      else this.lists.set(`${l.type}/${l.key}`, { ids: l.ids, json: l.json });
    }
  }
  async close() {}
  async destroy() {
    this.records.clear();
    this.lists.clear();
  }
}

type Socket = {
  on(event: string, listener: (payload: unknown) => void): void;
  off(event: string, listener: (payload: unknown) => void): void;
  emit(event: string, payload: unknown): void;
};

function socket(): Socket {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  return {
    on: (event, listener) => {
      const held = listeners.get(event) ?? new Set();
      held.add(listener);
      listeners.set(event, held);
    },
    off: (event, listener) => {
      listeners.get(event)?.delete(listener);
    },
    emit: (event, payload) => {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(payload);
    },
  };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

async function runScenario(source: string): Promise<string> {
  const out: string[] = [];
  const print = (line: string) => out.push(line);
  const fetchers = new Map<string, Fetcher>();
  const observers = new Map<
    string,
    {
      keyed?: KeyedQueryObserver<unknown>;
      paged?: PagedQueryObserver<unknown, number>;
      stop: () => void;
    }
  >();
  const ops = new Map<string, Op>();
  const captured = new Map<string, unknown>();
  const persisters = new Map<string, MemoryPersister>();
  const stores = new Map<string, Store>();
  const models = new Map<string, { handle: ModelHandle<Record<string, unknown>>; key: string }>();
  const sources = new Map<string, SourceHandle<Record<string, unknown>>>();
  const sockets = new Map<string, Socket>();
  const listening = new Map<string, () => void>();
  const model = (id: string) => {
    const m = models.get(id);
    if (!m) throw new Error(`no model ${id}`);
    return m;
  };
  setActiveStore(undefined);

  const fetcher = (name: string): Fetcher => {
    const f = fetchers.get(name);
    if (!f) throw new Error(`no fetcher ${name}`);
    return f;
  };
  const start = (id: string, work: Promise<unknown>) => {
    const op: Op = { status: 'pending' };
    ops.set(id, op);
    work.then(
      (value) => {
        op.status = `ok ${show(value)}`;
      },
      (error: unknown) => {
        op.status = outcome(error);
      },
    );
  };
  const options = (words: string[]) => {
    const o: Record<string, unknown> = {};
    for (const word of words) {
      const [name, value] = word.split(/=(.*)/s) as [string, string | undefined];
      if (name === 'stale') o.staleTime = Number(value);
      else if (name === 'gc') o.gcTime = Number(value);
      else if (name === 'retry') o.retry = Number(value);
      else if (name === 'interval') o.refetchInterval = Number(value);
      else if (name === 'focus') o.refetchOnFocus = value !== 'false';
      else if (name === 'screen') o.refetchOnScreenFocus = value !== 'false';
      else if (name === 'enabled') o.enabled = value !== 'false';
      else if (name === 'keep') o.keepsPrevious = true;
      else if (name === 'select')
        o.select = value === 'count' ? (raw: unknown[]) => raw.length : (raw: unknown[]) => raw[0];
      else if (name === 'placeholder') {
        const held = JSON.parse(value as string);
        o.placeholder = () => held;
      } else if (name !== 'last') throw new Error(`option ${word}`);
    }
    return o;
  };
  const flags = (v: {
    isLoading: boolean;
    isStale: boolean;
    isFetching: boolean;
    isRefetching: boolean;
    isPlaceholder: boolean;
    isPaused: boolean;
    error: unknown;
    updatedAt: Date | undefined;
  }) =>
    [
      v.isLoading ? ' loading' : '',
      v.isStale ? ' stale' : '',
      v.isFetching ? ' fetching' : '',
      v.isRefetching ? ' refetching' : '',
      v.isPlaceholder ? ' placeholder' : '',
      v.isPaused ? ' paused' : '',
      ` error=${v.error === undefined || v.error === null ? 'none' : (v.error as Error).message}`,
      ` updated=${v.updatedAt === undefined ? 'none' : `+${v.updatedAt.getTime() - T0}`}`,
    ].join('');

  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    print(`> ${line}`);
    const [command, ...args] = line.split(/\s+/) as [string, ...string[]];
    const key = () => JSON.parse(args[0] as string) as Key;
    switch (command) {
      case 'fetcher':
        fetchers.set(
          args[0] as string,
          new Fetcher(args[0] as string, args[1] as string, args.slice(2), print),
        );
        break;
      case 'calls': {
        const f = fetcher(args[0] as string);
        const aborted = f.calls.filter((c) => c.signal.aborted).map((c) => ` #${c.n}`);
        const open = f.calls.filter((c) => c.open).map((c) => ` #${c.n}`);
        print(
          `${f.name}: ${f.calls.length} call(s); aborted:${aborted.join('') || ' none'}; open:${open.join('') || ' none'}`,
        );
        break;
      }
      case 'resolve':
      case 'reject': {
        const call = fetcher(args[0] as string).oldest();
        if (!call) {
          print('no open call');
          break;
        }
        call.open = false;
        if (command === 'resolve') call.resolve(JSON.parse(args[1] as string));
        else call.reject(new Error(args[1]));
        break;
      }
      case 'observe': {
        const f = fetcher(args[2] as string);
        const observer = new KeyedQueryObserver<unknown>({
          key: JSON.parse(args[1] as string),
          fetch: (signal) => f.fetch(signal),
          ...options(args.slice(3)),
        });
        const stop = observer.subscribe(() => {});
        observer.sync();
        observers.set(args[0] as string, { keyed: observer, stop });
        break;
      }
      case 'paged': {
        const f = fetcher(args[2] as string);
        const last = Number(
          args
            .slice(3)
            .find((w) => w.startsWith('last='))
            ?.slice(5),
        );
        const observer = new PagedQueryObserver<unknown, number>({
          key: JSON.parse(args[1] as string),
          fetch: (page, signal) => f.fetch(signal, page),
          initialPage: 0,
          nextPage: (_last, pages) => (pages.length <= last ? pages.length : undefined),
          ...options(args.slice(3)),
        });
        const stop = observer.subscribe(() => {});
        observer.sync();
        observers.set(args[0] as string, { paged: observer, stop });
        break;
      }
      case 'options': {
        const held = observers.get(args[0] as string);
        const f = fetcher(args[2] as string);
        held?.keyed?.setOptions({
          key: JSON.parse(args[1] as string),
          fetch: (signal) => f.fetch(signal),
          ...options(args.slice(3)),
        });
        held?.keyed?.sync();
        break;
      }
      case 'view': {
        const held = observers.get(args[0] as string);
        if (held?.keyed) {
          const v = held.keyed.view();
          print(`${args[0]}: value=${show(v.value)}${flags(v)}`);
        } else if (held?.paged) {
          const v = held.paged.view();
          print(
            `${args[0]}: pages=${JSON.stringify(v.pages)} params=${JSON.stringify(v.pageParams)}${v.hasMore ? ' more' : ' end'}${v.isLoadingMore ? ' loadingMore' : ''}${flags(v)}`,
          );
        }
        break;
      }
      case 'screen': {
        const held = observers.get(args[0] as string);
        held?.keyed?.screenFocused();
        held?.paged?.screenFocused();
        break;
      }
      case 'drop': {
        const held = observers.get(args[0] as string);
        held?.stop();
        held?.keyed?.dispose();
        held?.paged?.dispose();
        observers.delete(args[0] as string);
        break;
      }
      case 'more':
      case 'refetch': {
        const held = observers.get(args[1] as string);
        const handle = held?.paged ? held.paged.view().handle : held?.keyed?.view().handle;
        if (!handle) throw new Error(`no reader ${args[1]}`);
        start(
          args[0] as string,
          command === 'more'
            ? (handle as unknown as { loadMore(): Promise<unknown> }).loadMore()
            : handle.refetch(),
        );
        break;
      }
      case 'get':
        print(`${args[0]} = ${show(queryGet(queryCache, key()))}`);
        break;
      case 'set':
        querySet(queryCache, key(), JSON.parse(args[1] as string));
        break;
      case 'update':
        if (args[1] === 'none') queryUpdate(queryCache, key(), () => undefined);
        else {
          const item = JSON.parse(args[2] as string);
          queryUpdate<unknown[]>(queryCache, key(), (old) => [...(old ?? []), item]);
        }
        break;
      case 'updatewhere': {
        const prefix = key();
        const patch = args[1] === 'none' ? undefined : JSON.parse(args[2] as string);
        queryUpdateWhere<Record<string, unknown>>(
          queryCache,
          (k) => keyStartsWith(k, prefix),
          (old) => (patch === undefined ? undefined : { ...old, ...patch }),
        );
        break;
      }
      case 'invalidate': {
        const refetch = args.find((w) => w.startsWith('refetch='))?.slice(8) ?? 'active';
        queryInvalidate(queryCache, key(), args.includes('exact'), undefined, refetch);
        break;
      }
      case 'cancel':
        queryCancel(queryCache, key());
        break;
      case 'remove':
        queryRemove(queryCache, key());
        break;
      case 'holds': {
        const entries = (queryCache as unknown as { entries: Map<string, unknown> }).entries;
        print(`${args[0]} held: ${entries.has(hashKey(key()))}`);
        break;
      }
      case 'hash':
        print(hashKey(key()));
        break;
      case 'prefix':
        print(`${keyStartsWith(key(), JSON.parse(args[1] as string))}`);
        break;
      case 'capture':
        captured.set(args[0] as string, queryGet(queryCache, key()));
        break;
      case 'same':
        print(`same: ${queryGet(queryCache, key()) === captured.get(args[0] as string)}`);
        break;
      case 'fetch':
      case 'prefetch': {
        const f = fetcher(args[2] as string);
        const stale = args.find((w) => w.startsWith('stale='))?.slice(6);
        const retry = args.find((w) => w.startsWith('retry='))?.slice(6);
        const read = command === 'fetch' ? queryFetch : queryPrefetch;
        start(
          args[0] as string,
          read(
            queryCache,
            JSON.parse(args[1] as string),
            (signal) => f.fetch(signal),
            stale === undefined ? undefined : Number(stale),
            retry === undefined ? undefined : Number(retry),
            true,
          ),
        );
        break;
      }
      case 'refetchkeys':
        start(args[0] as string, queryRefetchKeys(queryCache, JSON.parse(args[1] as string)));
        break;
      case 'mutate': {
        const mutationKey = JSON.parse(args[1] as string) as Key;
        const input = JSON.parse(args[2] as string);
        const f = fetcher(args[3] as string);
        const optimistic = args.find((w) => w.startsWith('optimistic='))?.slice(11);
        const optimisticWhere = args.find((w) => w.startsWith('optimisticwhere='))?.slice(16);
        start(
          args[0] as string,
          (async () => {
            // Data.bloom's `Mutation.callAsFunction`, over the same externs.
            const done = queryMutationStarted(queryCache, mutationKey, input);
            let record: ReturnType<typeof queryOptimistic> | undefined;
            if (optimistic !== undefined) {
              const at = optimistic.indexOf(']:') + 1;
              const target = JSON.parse(optimistic.slice(0, at)) as Key;
              const value = JSON.parse(optimistic.slice(at + 1));
              record = queryOptimistic(queryCache, () =>
                queryUpdate(queryCache, target, () => value),
              );
            }
            if (optimisticWhere !== undefined) {
              const at = optimisticWhere.indexOf(']:') + 1;
              const prefix = JSON.parse(optimisticWhere.slice(0, at)) as Key;
              const patch = JSON.parse(optimisticWhere.slice(at + 1));
              record = queryOptimistic(queryCache, () =>
                queryUpdateWhere<Record<string, unknown>>(
                  queryCache,
                  (k) => keyStartsWith(k, prefix),
                  (old) => ({ ...old, ...patch }),
                ),
              );
            }
            try {
              const output = await f.fetch(new AbortController().signal);
              done();
              return output;
            } catch (error) {
              if (record) queryRollback(queryCache, record);
              done();
              throw error;
            }
          })(),
        );
        break;
      }
      case 'pendingargs':
        print(`pending ${args[0]}: ${JSON.stringify(queryPending(queryCache, key()))}`);
        break;
      case 'await':
        print(`${args[0]}: ${ops.get(args[0] as string)?.status ?? 'unknown'}`);
        break;
      case 'advance':
        await jest.advanceTimersByTimeAsync(Number(args[0]));
        break;
      case 'focus':
        environment.setFocused(true);
        break;
      case 'blur':
        environment.setFocused(false);
        break;
      case 'online':
        environment.setOnline(true);
        break;
      case 'offline':
        environment.setOnline(false);
        break;
      case 'configure':
        queryCache.configure({ pausesOffline: args[0] === 'pausesOffline=true' });
        break;
      case 'persister':
        persisters.set(args[0] as string, new MemoryPersister());
        break;
      case 'store': {
        const store = new Store({ persister: args[1] ? persisters.get(args[1]) : undefined });
        stores.set(args[0] as string, store);
        setActiveStore(store);
        break;
      }
      case 'closestore':
        void stores.get(args[0] as string)?.close();
        break;
      case 'flushstore':
        start(args[0] as string, stores.get(args[1] as string)?.flush() ?? Promise.resolve());
        break;
      case 'stored': {
        const p = persisters.get(args[0] as string) as MemoryPersister;
        for (const [k, json] of [...p.records].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
          print(`record ${k}: ${json}`);
        for (const [k, l] of [...p.lists].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
          print(`list ${k}: ${JSON.stringify(l.ids)} ${l.json}`);
        break;
      }
      case 'model':
        models.set(args[0] as string, {
          handle: modelRegister(args[1] as string, args[2] as string, args[3] === 'persist'),
          key: args[2] as string,
        });
        break;
      case 'insert':
        modelInsert(model(args[0] as string).handle, JSON.parse(args[1] as string));
        break;
      case 'record':
        print(
          `${args[0]}/${args[1]} = ${show(modelGet(model(args[0] as string).handle, args[1] as string))}`,
        );
        break;
      case 'change': {
        const fields = JSON.parse(args[2] as string) as Record<string, unknown>;
        const changed = modelUpdate(model(args[0] as string).handle, args[1] as string, (n) => ({
          ...n,
          ...fields,
        }));
        print(`changed: ${changed}`);
        break;
      }
      case 'delete':
        print(`deleted: ${modelDelete(model(args[0] as string).handle, args[1] as string)}`);
        break;
      case 'all':
        print(`${args[0]}: ${JSON.stringify(modelAll(model(args[0] as string).handle))}`);
        break;
      case 'sorted': {
        const m = model(args[0] as string);
        const sorted = [...modelAll(m.handle)].sort(
          compareBy(args[1] as string, args[2] === 'reverse'),
        );
        print(`sorted: ${JSON.stringify(sorted.map((r) => r[m.key]))}`);
        break;
      }
      case 'keyname':
        print(`keyName: ${show(keyName(args[0] === 'none' ? undefined : args[0]))}`);
        break;
      case 'action': {
        const m = model(args[1] as string);
        const key = args[2] as string;
        const fields = JSON.parse(args[3] as string) as Record<string, unknown>;
        const f = fetcher(args[4] as string);
        const run = actionMake<Record<string, unknown>, unknown>(
          'change',
          (partial) => {
            modelUpdate(m.handle, key, (n) => ({ ...n, ...partial }));
          },
          () => f.fetch(new AbortController().signal),
        );
        start(args[0] as string, actionCall(run, fields));
        break;
      }
      case 'source': {
        const m = model(args[1] as string);
        const f = fetcher(args[3] as string);
        sources.set(
          args[0] as string,
          sourceMake(m.handle, args[2] as string, async (cursor, signal) => {
            const page = (await f.fetch(signal, cursor)) as {
              items: Record<string, unknown>[];
              next: string | null;
            };
            return { items: page.items, next: page.next ?? undefined };
          }),
        );
        break;
      }
      case 'refreshsource':
      case 'moresource': {
        const handle = sources.get(args[1] as string) as SourceHandle<Record<string, unknown>>;
        start(
          args[0] as string,
          (command === 'refreshsource' ? sourceRefresh : sourceMore)(handle),
        );
        break;
      }
      case 'sourceids': {
        const handle = sources.get(args[0] as string) as SourceHandle<Record<string, unknown>>;
        print(`${args[0]}: ${show(handle.source.list.get(handle.name)?.ids)}`);
        break;
      }
      case 'socket':
        sockets.set(args[0] as string, socket());
        break;
      case 'listen': {
        const m = model(args[3] as string);
        listening.set(
          args[0] as string,
          realtimeListen(sockets.get(args[1] as string) as Socket, {
            [args[2] as string]: (payload) =>
              modelInsert(m.handle, [payload as Record<string, unknown>]),
          }),
        );
        break;
      }
      case 'emit':
        sockets.get(args[0] as string)?.emit(args[1] as string, JSON.parse(args[2] as string));
        break;
      case 'unlisten':
        listening.get(args[0] as string)?.();
        break;
      default:
        throw new Error(`unknown command: ${line}`);
    }
    await settle();
  }
  for (const held of observers.values()) {
    held.stop();
    held.keyed?.dispose();
    held.paged?.dispose();
  }
  for (const stop of listening.values()) stop();
  for (const store of stores.values()) await store.close();
  setActiveStore(undefined);
  return `${out.join('\n')}\n`;
}

const scenarios = fs
  .readdirSync(DIR)
  .filter((file) => file.endsWith('.scenario'))
  .sort();

describe('data conformance (the .out the Kotlin runtime prints too)', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: T0, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    environment.setOnline(true);
    environment.setFocused(true);
  });
  afterEach(() => {
    queryCache.clear();
    jest.useRealTimers();
  });

  it.each(scenarios)('%s', async (file) => {
    const text = await runScenario(fs.readFileSync(path.join(DIR, file), 'utf8'));
    const expected = path.join(DIR, file.replace(/\.scenario$/, '.out'));
    if (process.env.UPDATE_DATA_CONFORMANCE) fs.writeFileSync(expected, text);
    expect(text).toBe(fs.readFileSync(expected, 'utf8'));
  });
});
