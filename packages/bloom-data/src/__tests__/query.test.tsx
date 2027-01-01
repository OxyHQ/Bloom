import { createElement } from 'react';

import { environment, resetEnvironmentForTests } from '../environment';
import {
  hashKey,
  type InstalledClient,
  keyStartsWith,
  type KeyedQueryView,
  type PagedQueryView,
  QueryCache,
  type QueryKey,
  useKeyedQuery,
  usePagedQuery,
} from '../index';
import { render, settle, update } from './support/render';

interface Call {
  key: string;
  signal: AbortSignal;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
}

function server() {
  const calls: Call[] = [];
  const fetch =
    (key: string) =>
    <T,>(signal: AbortSignal) =>
      new Promise<T>((resolve, reject) =>
        calls.push({ key, signal, resolve: resolve as (v: unknown) => void, reject }),
      );
  return { calls, fetch };
}

let cache: QueryCache;
beforeEach(() => {
  resetEnvironmentForTests();
  cache = new QueryCache();
});
afterEach(() => cache.clear());

function Reader(props: {
  queryKey: QueryKey;
  fetch: (signal: AbortSignal) => Promise<unknown>;
  out: { view?: KeyedQueryView<unknown> };
  options?: Record<string, unknown>;
}) {
  props.out.view = useKeyedQuery({
    key: props.queryKey,
    fetch: props.fetch,
    cache,
    ...props.options,
  });
  return null;
}

describe('keys', () => {
  it('hashes as TanStack Query does: object keys sorted', () => {
    expect(hashKey(['feed', { b: 1, a: 2 }])).toBe('["feed",{"a":2,"b":1}]');
    expect(hashKey(['feed', { a: 2, b: 1 }])).toBe(hashKey(['feed', { b: 1, a: 2 }]));
  });

  it('matches by prefix', () => {
    expect(keyStartsWith(['feed', 'home', 1], ['feed'])).toBe(true);
    expect(keyStartsWith(['feed', 'home'], ['feed', 'home', 1])).toBe(false);
    expect(keyStartsWith(['posts'], ['feed'])).toBe(false);
  });
});

describe('the cache', () => {
  it('shares one fetch between readers of a key', async () => {
    const { calls, fetch } = server();
    const a = cache.run(['feed'], fetch('feed'));
    const b = cache.run(['feed'], fetch('feed'));
    expect(calls).toHaveLength(1);
    calls[0]?.resolve(['p1']);
    await expect(a).resolves.toEqual(['p1']);
    await expect(b).resolves.toEqual(['p1']);
    expect(cache.get(['feed'])).toEqual(['p1']);
  });

  it('keeps the value held when an equal answer comes (structural sharing)', async () => {
    cache.set(['post', 1], { id: 1, tags: ['a'] });
    const before = cache.get(['post', 1]);
    const { calls, fetch } = server();
    const read = cache.run(['post', 1], fetch('post'));
    calls[0]?.resolve({ id: 1, tags: ['a'] });
    await read;
    expect(cache.get(['post', 1])).toBe(before);
  });

  it('sets with an updater, and an updater giving undefined changes nothing', () => {
    cache.set(['n'], 1);
    cache.set<number>(['n'], (old) => (old ?? 0) + 1);
    expect(cache.get(['n'])).toBe(2);
    cache.set<number>(['n'], () => undefined);
    expect(cache.get(['n'])).toBe(2);
  });

  it('fetch gives a fresh value without reading, and reads a stale one', async () => {
    const { calls, fetch } = server();
    cache.set(['me'], 'old');
    await expect(cache.fetch({ key: ['me'], fetch: fetch('me'), staleTime: 60_000 })).resolves.toBe(
      'old',
    );
    expect(calls).toHaveLength(0);
    const read = cache.fetch({ key: ['me'], fetch: fetch('me'), staleTime: 0 });
    calls[0]?.resolve('new');
    await expect(read).resolves.toBe('new');
  });

  it('retries with backoff, keeping the value, then reports the error', async () => {
    jest.useFakeTimers();
    try {
      let tries = 0;
      cache.set(['x'], 'held');
      const read = cache.run(
        ['x'],
        async () => {
          tries++;
          throw new Error('down');
        },
        { retry: 2, force: true },
      );
      const failed = expect(read).rejects.toThrow('down');
      await jest.advanceTimersByTimeAsync(1000);
      await jest.advanceTimersByTimeAsync(2000);
      await failed;
      expect(tries).toBe(3);
      expect(cache.get(['x'])).toBe('held');
      expect(cache.state(['x']).error).toBeInstanceOf(Error);
    } finally {
      jest.useRealTimers();
    }
  });

  it('joins a first read in flight on invalidate, and supersedes one once a value is held', async () => {
    const { calls, fetch } = server();
    const first = cache.run(['lists'], fetch('lists'));
    const joined = cache.run(['lists'], fetch('lists'), { force: true });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.signal.aborted).toBe(false);
    calls[0]?.resolve('a');
    await expect(first).resolves.toBe('a');
    await expect(joined).resolves.toBe('a');

    const second = cache.run(['lists'], fetch('lists'), { force: true });
    second.catch(() => {});
    const third = cache.run(['lists'], fetch('lists'), { force: true });
    expect(calls).toHaveLength(3);
    expect(calls[1]?.signal.aborted).toBe(true);
    calls[2]?.resolve('b');
    await expect(third).resolves.toBe('b');
  });

  it('cancel fires the fetch signal and changes nothing', async () => {
    const { calls, fetch } = server();
    cache.set(['feed'], 'held');
    const read = cache.run(['feed'], fetch('feed'), { force: true });
    read.catch(() => {});
    cache.cancel({ key: ['feed'] });
    expect(calls[0]?.signal.aborted).toBe(true);
    calls[0]?.reject(new Error('aborted'));
    await read.catch(() => {});
    expect(cache.state(['feed'])).toMatchObject({
      data: 'held',
      fetching: false,
      error: undefined,
    });
  });

  it('rolls an optimistic change back over every key it set', () => {
    cache.set(['post', 1], { liked: false });
    cache.set(['feed'], [{ id: 1, liked: false }]);
    const record = cache.optimistic(() => {
      cache.set(['post', 1], { liked: true });
      cache.set(['feed'], [{ id: 1, liked: true }]);
      cache.set(['post', 1], { liked: true, count: 1 });
    });
    expect(cache.get(['post', 1])).toEqual({ liked: true, count: 1 });
    cache.rollback(record);
    expect(cache.get(['post', 1])).toEqual({ liked: false });
    expect(cache.get(['feed'])).toEqual([{ id: 1, liked: false }]);
  });

  it('updateWhere changes every matching key holding a value, not empty or paged ones, and rolls back', () => {
    cache.set(['design', 'u1', 'a'], { theme: 'light', bio: true });
    cache.set(['design', 'u1', 'b'], { theme: 'light' });
    cache.set(['design', 'u2'], { theme: 'light' });
    cache.set(['design', 'u1', 'none'], null);
    cache.set(['design', 'u1', 'feed'], { pages: [{ theme: 'light' }], pageParams: [0] });
    cache.entry(['design', 'u1', 'empty']);
    const u1 = (key: QueryKey) => key[0] === 'design' && key[1] === 'u1';
    const record = cache.optimistic(() =>
      cache.updateWhere<{ theme: string }>(u1, (design) =>
        design.theme === 'dark' ? undefined : { ...design, theme: 'dark' },
      ),
    );
    expect(cache.get(['design', 'u1', 'a'])).toEqual({ theme: 'dark', bio: true });
    expect(cache.get(['design', 'u1', 'b'])).toEqual({ theme: 'dark' });
    expect(cache.get(['design', 'u2'])).toEqual({ theme: 'light' });
    expect(cache.get(['design', 'u1', 'none'])).toBeNull();
    expect(cache.get(['design', 'u1', 'feed'])).toEqual({
      pages: [{ theme: 'light' }],
      pageParams: [0],
    });
    expect(cache.state(['design', 'u1', 'empty']).hasData).toBe(false);
    expect([...record.snapshots.keys()]).toEqual([
      hashKey(['design', 'u1', 'a']),
      hashKey(['design', 'u1', 'b']),
    ]);
    cache.rollback(record);
    expect(cache.get(['design', 'u1', 'a'])).toEqual({ theme: 'light', bio: true });
    expect(cache.get(['design', 'u1', 'b'])).toEqual({ theme: 'light' });
  });

  it('a rollback restores a key that was empty as empty in an installed client too', () => {
    const data = new Map<string, unknown>();
    const client: InstalledClient = {
      getQueryData: (key) => data.get(hashKey(key)),
      setQueryData: (key, value) => data.set(hashKey(key), value),
      invalidateQueries: () => {},
      cancelQueries: () => {},
      removeQueries: (filters) => {
        expect(filters).toEqual({ queryKey: ['post', 7], exact: true });
        data.delete(hashKey(filters?.queryKey as QueryKey));
      },
    };
    cache.install(client);
    const record = cache.optimistic(() => cache.set(['post', 7], { liked: true }));
    expect(data.get(hashKey(['post', 7]))).toEqual({ liked: true });
    cache.rollback(record);
    expect(data.has(hashKey(['post', 7]))).toBe(false);
    expect(cache.get(['post', 7])).toBeUndefined();
  });

  it('a key read with persists: false reaches an installed client as an unpersisted query', async () => {
    const data = new Map<string, unknown>();
    const built: unknown[] = [];
    const client: InstalledClient = {
      getQueryData: (key) => data.get(hashKey(key)),
      setQueryData: (key, value) => data.set(hashKey(key), value),
      invalidateQueries: () => {},
      cancelQueries: () => {},
      getQueryCache: () => ({
        subscribe: () => () => {},
        build: (_client, options) => built.push(options),
      }),
    };
    cache.install(client);
    await cache.fetch({ key: ['membership', 1], fetch: async () => 'body', persists: false });
    await cache.fetch({ key: ['feed'], fetch: async () => 'posts' });
    expect(data.get(hashKey(['membership', 1]))).toBe('body');
    expect(built).toEqual([{ queryKey: ['membership', 1], meta: { persist: false } }]);
  });

  it('lists the arguments of the mutations of a key in flight', () => {
    const done = cache.mutationStarted(['like'], 'p1');
    cache.mutationStarted(['like'], 'p2');
    expect(cache.pending(['like'])).toEqual(['p1', 'p2']);
    done();
    expect(cache.pending(['like'])).toEqual(['p2']);
  });
});

describe('useKeyedQuery', () => {
  it('stops loading when the first read fails, and keeps the error while it reads again', async () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    render(
      createElement(Reader, {
        queryKey: ['blocked'],
        fetch: fetch('blocked'),
        out,
        options: { retry: 0 },
      }),
    );
    expect(out.view).toMatchObject({ isLoading: true, isFetching: true });
    await settle(() => calls[0]?.reject(new Error('down')));
    expect(out.view).toMatchObject({ value: undefined, isLoading: false, isFetching: false });
    expect(out.view?.error).toBeInstanceOf(Error);
    update(() => void out.view?.handle.refetch().catch(() => {}));
    expect(out.view).toMatchObject({ isLoading: false, isFetching: true });
    await settle(() => calls[1]?.resolve(['ok']));
    expect(out.view).toMatchObject({ value: ['ok'], isLoading: false, error: undefined });
  });
  it('reads once, shows the value, and refetches on invalidate', async () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    render(createElement(Reader, { queryKey: ['feed', 'home'], fetch: fetch('feed'), out }));
    expect(out.view).toMatchObject({ value: undefined, isLoading: true, isFetching: true });
    await settle(() => calls[0]?.resolve(['p1']));
    expect(out.view).toMatchObject({
      value: ['p1'],
      isLoading: false,
      isFetching: false,
      isStale: true,
    });
    expect(out.view?.updatedAt).toBeInstanceOf(Date);
    update(() => cache.invalidate({ key: ['feed'] }));
    expect(calls).toHaveLength(2);
    expect(out.view).toMatchObject({ isRefetching: true });
    await settle(() => calls[1]?.resolve(['p2']));
    expect(out.view?.value).toEqual(['p2']);
    // The refetch's answer clears the invalidation without reading a third time.
    expect(calls).toHaveLength(2);
  });

  it('a fresh value is not read again by a second reader', async () => {
    const { calls, fetch } = server();
    cache.set(['me'], 'me');
    const out: { view?: KeyedQueryView<unknown> } = {};
    render(
      createElement(Reader, {
        queryKey: ['me'],
        fetch: fetch('me'),
        out,
        options: { staleTime: 60_000 },
      }),
    );
    expect(calls).toHaveLength(0);
    expect(out.view).toMatchObject({ value: 'me', isStale: false });
  });

  it('a disabled query reads nothing', () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    render(
      createElement(Reader, {
        queryKey: ['x'],
        fetch: fetch('x'),
        out,
        options: { enabled: false },
      }),
    );
    expect(calls).toHaveLength(0);
    expect(out.view?.isLoading).toBe(true);
  });

  it('selects from the raw value, which the cache keeps', async () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    const select = (raw: unknown) => (raw as { items: string[] }).items.length;
    render(
      createElement(Reader, { queryKey: ['list'], fetch: fetch('list'), out, options: { select } }),
    );
    await settle(() => calls[0]?.resolve({ items: ['a', 'b'] }));
    expect(out.view?.value).toBe(2);
    expect(cache.get(['list'])).toEqual({ items: ['a', 'b'] });
  });

  it('keeps the previous key value as a placeholder while the next key loads', async () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    const tree = render(
      createElement(Reader, {
        queryKey: ['q', 'a'],
        fetch: fetch('a'),
        out,
        options: { keepsPrevious: true },
      }),
    );
    await settle(() => calls[0]?.resolve('A'));
    update(() =>
      tree.update(
        createElement(Reader, {
          queryKey: ['q', 'b'],
          fetch: fetch('b'),
          out,
          options: { keepsPrevious: true },
        }),
      ),
    );
    expect(out.view).toMatchObject({ value: 'A', isPlaceholder: true, isLoading: false });
    await settle(() => calls[1]?.resolve('B'));
    expect(out.view).toMatchObject({ value: 'B', isPlaceholder: false });
  });

  it('the last reader leaving fires the fetch signal', () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    const tree = render(createElement(Reader, { queryKey: ['slow'], fetch: fetch('slow'), out }));
    expect(calls[0]?.signal.aborted).toBe(false);
    update(() => tree.unmount());
    expect(calls[0]?.signal.aborted).toBe(true);
  });

  it('coming to the front reads a stale, observed value again', async () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    render(createElement(Reader, { queryKey: ['f'], fetch: fetch('f'), out }));
    await settle(() => calls[0]?.resolve(1));
    update(() => {
      environment.setFocused(false);
      environment.setFocused(true);
    });
    expect(calls).toHaveLength(2);
  });

  it('refetch() reads again now', async () => {
    const { calls, fetch } = server();
    const out: { view?: KeyedQueryView<unknown> } = {};
    render(
      createElement(Reader, {
        queryKey: ['r'],
        fetch: fetch('r'),
        out,
        options: { staleTime: 60_000 },
      }),
    );
    await settle(() => calls[0]?.resolve(1));
    let done: Promise<unknown> | undefined;
    update(() => {
      done = out.view?.handle.refetch();
    });
    await settle(async () => {
      calls[1]?.resolve(2);
      await done;
    });
    expect(out.view?.value).toBe(2);
  });
});

function PagedReader(props: {
  out: { view?: PagedQueryView<{ items: string[]; next?: string }, string | undefined> };
  fetch: (
    page: string | undefined,
    signal: AbortSignal,
  ) => Promise<{ items: string[]; next?: string }>;
}) {
  props.out.view = usePagedQuery({
    key: ['posts'],
    fetch: props.fetch,
    initialPage: undefined as string | undefined,
    nextPage: (last) => last.next,
    cache,
  });
  return null;
}

describe('usePagedQuery', () => {
  it('reads the first page, then the next ones, into InfiniteData', async () => {
    const pages: Record<string, { items: string[]; next?: string }> = {
      first: { items: ['a', 'b'], next: 'c2' },
      c2: { items: ['c'] },
    };
    const fetch = async (page: string | undefined) =>
      pages[page ?? 'first'] as { items: string[]; next?: string };
    const out: { view?: PagedQueryView<{ items: string[]; next?: string }, string | undefined> } =
      {};
    render(createElement(PagedReader, { out, fetch }));
    await settle();
    expect(out.view?.pages).toHaveLength(1);
    expect(out.view?.hasMore).toBe(true);
    await settle(() => out.view?.handle.loadMore());
    expect(out.view?.pages.map((p) => p.items)).toEqual([['a', 'b'], ['c']]);
    expect(out.view?.pageParams).toEqual([undefined, 'c2']);
    expect(out.view?.hasMore).toBe(false);
    expect(cache.get(['posts'])).toEqual({
      pages: [pages.first, pages.c2],
      pageParams: [undefined, 'c2'],
    });
  });
});

describe('install', () => {
  it("reads the installed client's readers of a key again on refetch, and waits for them", async () => {
    let finish: (() => void) | undefined;
    const asked: unknown[] = [];
    cache.install({
      getQueryData: () => undefined,
      setQueryData: () => undefined,
      invalidateQueries: (filters) => {
        asked.push(filters);
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      },
      cancelQueries: () => undefined,
    });
    let done = false;
    const refetch = cache.refetch({ key: ['event', 1] }).then(() => {
      done = true;
    });
    expect(asked).toEqual([{ queryKey: ['event', 1], exact: undefined }]);
    await Promise.resolve();
    expect(done).toBe(false);
    finish?.();
    await refetch;
    expect(done).toBe(true);
  });
  it('mirrors a react-query client both ways', async () => {
    const data = new Map<string, unknown>();
    let listener:
      | ((event: {
          type: string;
          query: { queryKey: QueryKey; state: { data: unknown } };
          action: { type: string };
        }) => void)
      | undefined;
    const invalidated: unknown[] = [];
    const client: InstalledClient = {
      getQueryData: (key) => data.get(hashKey(key)),
      setQueryData: (key, value) => {
        data.set(hashKey(key), value);
        listener?.({
          type: 'updated',
          query: { queryKey: key, state: { data: value } },
          action: { type: 'success' },
        });
      },
      invalidateQueries: (filters) => invalidated.push(filters),
      cancelQueries: () => {},
      getQueryCache: () => ({
        subscribe: (l) => {
          listener = l as typeof listener;
          return () => {
            listener = undefined;
          };
        },
      }),
    };
    data.set(hashKey(['me']), 'from TS');
    const uninstall = cache.install(client);
    expect(cache.get(['me'])).toBe('from TS');
    cache.set(['feed'], ['p1']);
    expect(data.get(hashKey(['feed']))).toEqual(['p1']);
    // A TS write reaches a key Bloom holds.
    client.setQueryData(['feed'], ['p2']);
    expect(cache.get(['feed'])).toEqual(['p2']);
    cache.invalidate({ key: ['feed'] });
    expect(invalidated).toEqual([{ queryKey: ['feed'], exact: undefined, refetchType: 'active' }]);
    uninstall();
    expect(listener).toBeUndefined();
  });

  it("takes the client's query defaults while installed, under the app's own", async () => {
    const client: InstalledClient = {
      getQueryData: () => undefined,
      setQueryData: () => undefined,
      invalidateQueries: () => undefined,
      cancelQueries: () => undefined,
      getDefaultOptions: () => ({
        queries: { retry: false, staleTime: 60_000, gcTime: 1_000, refetchOnWindowFocus: false },
      }),
    };
    const uninstall = cache.install(client);
    expect(cache.defaults).toEqual({
      retry: 0,
      staleTime: 60_000,
      gcTime: 1_000,
      refetchOnFocus: false,
    });
    // `retry: false`: the first failure is the answer.
    let tries = 0;
    await expect(
      cache.run(['x'], async () => {
        tries++;
        throw new Error('down');
      }),
    ).rejects.toThrow('down');
    expect(tries).toBe(1);
    cache.configure({ staleTime: 5_000 });
    expect(cache.defaults.staleTime).toBe(5_000);
    uninstall();
    expect(cache.defaults).toEqual({ staleTime: 5_000 });
  });

  it("asks a client's retry function, with the failures so far and the error", async () => {
    const asked: [number, string][] = [];
    jest.useFakeTimers();
    try {
      cache.install({
        getQueryData: () => undefined,
        setQueryData: () => undefined,
        invalidateQueries: () => undefined,
        cancelQueries: () => undefined,
        getDefaultOptions: () => ({
          queries: {
            retry: (failures: number, error: unknown) => {
              asked.push([failures, (error as Error).message]);
              return failures < 1;
            },
          },
        }),
      });
      const read = cache.run(['y'], async () => {
        throw new Error('down');
      });
      const failed = expect(read).rejects.toThrow('down');
      await jest.advanceTimersByTimeAsync(1000);
      await failed;
      expect(asked).toEqual([
        [0, 'down'],
        [1, 'down'],
      ]);
    } finally {
      jest.useRealTimers();
    }
  });
});
