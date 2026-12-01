/**
 * @jest-environment node
 *
 * The data layer's conformance across backends: each crates/native/tests/data/<name>.scenario
 * drives Data.bloom's runtime one command a line, and <name>.out is what it prints. This runner
 * interprets them over `@oxy.so/bloom-data` and stdlib/Bloom/models.ts (the reference: with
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
 *   `interval=`, `focus=false`, `enabled=false`, `keep`, `select=count|first`, `placeholder=<v>`.
 * - `paged <id> <key> <fetcher> last=<n> [options]` (pages numbered from 0), `more <op> <id>`,
 *   `refetch <op> <id>`.
 * - `get|set|update (append <v>|none)|invalidate [exact] [refetch=all|none]|cancel|remove|holds|hash <key>`,
 *   `prefix <key> <prefix>`, `capture <key>` / `same <key>` (identity of the value held).
 * - `fetch|prefetch <op> <key> <fetcher> [stale=] [retry=]`, `refetchkeys <op> <key>`,
 *   `mutate <op> <key> <input> <fetcher> [optimistic=<key>:<v>]` (Data.bloom's `Mutation`),
 *   `pendingargs <key>`, `await <op>`.
 * - `advance <ms>`, `focus`, `blur`, `online`, `offline`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

import {
  environment,
  hashKey,
  KeyedQueryObserver,
  keyStartsWith,
  PagedQueryObserver,
  queryCache,
} from '@oxy.so/bloom-data';

import {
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
} from '../stdlib/Bloom/models';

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
    error: unknown;
    updatedAt: Date | undefined;
  }) =>
    [
      v.isLoading ? ' loading' : '',
      v.isStale ? ' stale' : '',
      v.isFetching ? ' fetching' : '',
      v.isRefetching ? ' refetching' : '',
      v.isPlaceholder ? ' placeholder' : '',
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
