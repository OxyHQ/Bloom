import {
  hashKey as tanstackHashKey,
  type InfiniteData,
  InfiniteQueryObserver,
  MutationObserver,
  QueryClient,
  QueryObserver,
} from '@tanstack/query-core';

import { resetEnvironmentForTests } from '../environment';
import { hashKey, type InstalledClient, QueryCache, type QueryKey } from '../query';
import { KeyedQueryObserver, type PagedValue, PagedQueryObserver } from '../query-observer';

/**
 * The bridge against a real TanStack `QueryClient`: TS readers are
 * `QueryObserver`/`InfiniteQueryObserver` (what `useQuery`/`useInfiniteQuery`
 * wrap), TS mutations `MutationObserver` (`useMutation`'s), and `.bloom`
 * readers the renderer-free observers the React hooks and the DOM renderer
 * both wrap.
 */

interface Call {
  readonly key: string;
  readonly signal: AbortSignal;
  resolve(value: unknown): void;
  reject(error: unknown): void;
}

/** A server whose answers the test gives, one call at a time. */
function server() {
  const calls: Call[] = [];
  const fetch =
    <T>(name: string) =>
    (signal: AbortSignal): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        calls.push({ key: name, signal, resolve: resolve as (v: unknown) => void, reject });
      });
  return { calls, fetch };
}

/** Lets promises, TanStack's scheduled notifications and timers of 0 run. */
async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

let client: QueryClient;
let cache: QueryCache;
let uninstall: () => void;
const stops: (() => void)[] = [];

beforeEach(() => {
  resetEnvironmentForTests();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  cache = new QueryCache();
  uninstall = cache.install(client);
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  uninstall();
  cache.clear();
  client.clear();
});

/** A TS `useQuery` of `key`: its latest result. */
function tsQuery<T>(key: QueryKey, queryFn: (signal: AbortSignal) => Promise<T>) {
  const observer = new QueryObserver<T>(client, {
    queryKey: key,
    queryFn: ({ signal }) => queryFn(signal),
  });
  const out = { result: observer.getCurrentResult() };
  const stop = observer.subscribe((result) => {
    out.result = result;
  });
  stops.push(stop);
  return { out, stop };
}

/** A `.bloom` `@Query(key:)` of `key`: its view. */
function bloomQuery<T>(key: QueryKey, fetch: (signal: AbortSignal) => Promise<T>) {
  const observer = new KeyedQueryObserver<T>({ key, fetch, cache });
  const stop = observer.subscribe(() => {});
  observer.sync();
  stops.push(stop);
  return { view: () => observer.view(), stop, observer };
}

describe('key identity', () => {
  it('hashes every key as TanStack does', () => {
    const keys: QueryKey[] = [
      ['savedPosts', 'viewer-1', { folder: 'all', sort: 'new' }],
      ['savedPosts', 'viewer-1', { sort: 'new', folder: 'all' }],
      ['insights', 7, null, true],
      ['insights', 7, undefined],
      ['market', { filters: { tags: ['a', 'b'], price: undefined } }],
    ];
    for (const key of keys) expect(hashKey(key)).toBe(tanstackHashKey(key));
    // `none` in an array position hashes as the TS `null` it replaced; inside an object it does not.
    expect(hashKey(['x', undefined])).toBe(tanstackHashKey(['x', null]));
    expect(hashKey(['x', { a: undefined }])).not.toBe(tanstackHashKey(['x', { a: null }]));
  });
});

describe('one read per key', () => {
  it('a .bloom @Query joins a TS useQuery of the key in flight', async () => {
    const { calls, fetch } = server();
    const ts = tsQuery(['me'], fetch('ts'));
    const bloom = bloomQuery(['me'], fetch('bloom'));
    await flush();
    expect(calls.map((c) => c.key)).toEqual(['ts']);
    expect(bloom.view().isFetching).toBe(true);
    calls[0]?.resolve({ name: 'Ana' });
    await flush();
    expect(ts.out.result.data).toEqual({ name: 'Ana' });
    expect(bloom.view().value).toEqual({ name: 'Ana' });
    expect(calls).toHaveLength(1);
  });

  it('a TS useQuery joins a .bloom @Query of the key in flight', async () => {
    const { calls, fetch } = server();
    const bloom = bloomQuery(['me'], fetch('bloom'));
    const ts = tsQuery(['me'], fetch('ts'));
    await flush();
    expect(calls.map((c) => c.key)).toEqual(['bloom']);
    expect(ts.out.result.isFetching).toBe(true);
    calls[0]?.resolve({ name: 'Ana' });
    await flush();
    expect(ts.out.result.data).toEqual({ name: 'Ana' });
    expect(bloom.view().value).toEqual({ name: 'Ana' });
    expect(calls).toHaveLength(1);
  });

  it('the last .bloom reader leaving keeps a read a TS reader waits on; with none it is aborted', async () => {
    const { calls, fetch } = server();
    const bloom = bloomQuery(['me'], fetch('bloom'));
    const ts = tsQuery(['me'], fetch('ts'));
    await flush();
    bloom.stop();
    expect(calls[0]?.signal.aborted).toBe(false);
    calls[0]?.resolve('kept');
    await flush();
    expect(ts.out.result.data).toBe('kept');

    const alone = bloomQuery(['alone'], fetch('alone'));
    await flush();
    alone.stop();
    expect(calls[1]?.signal.aborted).toBe(true);
    // The client's copy is reverted, not left loading or failed.
    expect(client.getQueryState(['alone'])?.fetchStatus).toBe('idle');
    expect(client.getQueryState(['alone'])?.status).toBe('pending');
  });
});

describe('TS → .bloom', () => {
  it('an invalidateQueries by prefix reads a .bloom @Query again, and is awaited with it', async () => {
    const { calls, fetch } = server();
    const bloom = bloomQuery(['savedPosts', 'v1', 'all'], fetch('saved'));
    await flush();
    calls[0]?.resolve(['p1']);
    await flush();
    expect(bloom.view().value).toEqual(['p1']);

    let done = false;
    const invalidated = client.invalidateQueries({ queryKey: ['savedPosts', 'v1'] }).then(() => {
      done = true;
    });
    await flush();
    expect(calls).toHaveLength(2);
    expect(done).toBe(false);
    calls[1]?.resolve(['p1', 'p2']);
    await invalidated;
    expect(bloom.view().value).toEqual(['p1', 'p2']);
  });

  it('an invalidation read by both caches is one request', async () => {
    const { calls, fetch } = server();
    const ts = tsQuery(['feed'], fetch('ts'));
    const bloom = bloomQuery(['feed'], fetch('bloom'));
    await flush();
    calls[0]?.resolve(['a']);
    await flush();
    void client.invalidateQueries({ queryKey: ['feed'] });
    await flush();
    expect(calls).toHaveLength(2);
    calls[1]?.resolve(['a', 'b']);
    await flush();
    expect(ts.out.result.data).toEqual(['a', 'b']);
    expect(bloom.view().value).toEqual(['a', 'b']);
    expect(calls).toHaveLength(2);
  });

  it("reaches a .bloom key the client holds no copy of yet, as TanStack's prefix match does", async () => {
    const { calls, fetch } = server();
    const bloom = bloomQuery(['notifications', null, 'unread'], fetch('n'));
    await flush();
    calls[0]?.resolve(3);
    await flush();
    // The client's copy is gone (a TS gc, a `removeQueries` elsewhere): the call still reaches it.
    const copy = client.getQueryCache().find({ queryKey: ['notifications', null, 'unread'] });
    expect(copy).toBeDefined();
    if (copy) client.getQueryCache().remove(copy);
    void client.invalidateQueries({ queryKey: ['notifications', null] });
    await flush();
    expect(calls).toHaveLength(2);
    calls[1]?.resolve(4);
    await flush();
    expect(bloom.view().value).toBe(4);
    // `undefined` is not `null` to a TanStack prefix.
    await client.invalidateQueries({ queryKey: ['notifications', undefined] });
    expect(calls).toHaveLength(2);
  });

  it('a setQueryData reaches a .bloom @Query, with its age', async () => {
    const { calls, fetch } = server();
    const bloom = bloomQuery(['folders'], fetch('f'));
    await flush();
    calls[0]?.resolve(['a']);
    await flush();
    client.setQueryData(['folders'], (old: string[] | undefined) => [...(old ?? []), 'b'], {
      updatedAt: 1_000,
    });
    expect(bloom.view().value).toEqual(['a', 'b']);
    expect(bloom.view().updatedAt?.getTime()).toBe(1_000);
  });

  it('a TS optimistic mutation cancels a .bloom read in flight, and its rollback and refetch reach the @Query', async () => {
    const { calls, fetch } = server();
    const key = ['labelers', 'v1'];
    const bloom = bloomQuery(key, fetch('read'));
    await flush();
    calls[0]?.resolve(['mod-a']);
    await flush();
    // A refetch is in flight when the mutation starts (labelers.bloom's onMutate).
    void bloom.observer.handle.refetch().catch(() => {});
    await flush();
    expect(calls).toHaveLength(2);
    let failMutation: ((error: unknown) => void) | undefined;
    const mutation = new MutationObserver<unknown, Error, string, { previous: unknown }>(client, {
      mutationFn: () =>
        new Promise((_, reject) => {
          failMutation = reject;
        }),
      onMutate: async (labeler) => {
        await client.cancelQueries({ queryKey: key });
        const previous = client.getQueryData(key);
        client.setQueryData(key, (old: string[] | undefined) => [...(old ?? []), labeler]);
        return { previous };
      },
      onError: (_error, _labeler, context) => {
        client.setQueryData(key, context?.previous);
      },
      onSettled: () => client.invalidateQueries({ queryKey: key }),
    });
    const mutated = mutation.mutate('mod-b').catch(() => {});
    await flush();
    expect(calls[1]?.signal.aborted).toBe(true);
    expect(bloom.view().value).toEqual(['mod-a', 'mod-b']);
    // The cancelled read's late answer writes nothing.
    calls[1]?.resolve(['stale']);
    await flush();
    expect(bloom.view().value).toEqual(['mod-a', 'mod-b']);
    expect(bloom.view().error).toBeUndefined();

    failMutation?.(new Error('rejected'));
    await flush();
    expect(bloom.view().value).toEqual(['mod-a']);
    // onSettled's invalidation reads the key again.
    expect(calls).toHaveLength(3);
    calls[2]?.resolve(['mod-a', 'mod-c']);
    await mutated;
    await flush();
    expect(bloom.view().value).toEqual(['mod-a', 'mod-c']);
  });

  it('removeQueries and clear (an account switch) read a .bloom @Query again from the start', async () => {
    const { calls, fetch } = server();
    const bloom = bloomQuery(['me'], fetch('me'));
    await flush();
    calls[0]?.resolve('viewer-1');
    await flush();
    client.clear();
    expect(bloom.view().value).toBeUndefined();
    expect(bloom.view().isLoading).toBe(true);
    await flush();
    expect(calls).toHaveLength(2);
    calls[1]?.resolve('viewer-2');
    await flush();
    expect(bloom.view().value).toBe('viewer-2');
    client.removeQueries({ queryKey: ['me'] });
    expect(bloom.view().value).toBeUndefined();
  });
});

describe('.bloom → TS', () => {
  it('a .bloom invalidate reads a TS useQuery again, one request for both readers', async () => {
    const { calls, fetch } = server();
    const ts = tsQuery(['post', 7], fetch('ts'));
    const bloom = bloomQuery(['post', 7], fetch('bloom'));
    await flush();
    calls[0]?.resolve({ likes: 1 });
    await flush();
    cache.invalidate({ key: ['post'] });
    await flush();
    expect(calls).toHaveLength(2);
    calls[1]?.resolve({ likes: 2 });
    await flush();
    expect(ts.out.result.data).toEqual({ likes: 2 });
    expect(bloom.view().value).toEqual({ likes: 2 });
  });

  it('a .bloom invalidate reaches a key only TS reads', async () => {
    const { calls, fetch } = server();
    const ts = tsQuery(['bookmarks', 'v1'], fetch('ts'));
    await flush();
    calls[0]?.resolve(['b1']);
    await flush();
    cache.invalidate({ key: ['bookmarks'] });
    await flush();
    calls[1]?.resolve(['b1', 'b2']);
    await flush();
    expect(ts.out.result.data).toEqual(['b1', 'b2']);
  });

  it("a .bloom Mutation's optimistic edit reaches a TS useQuery, and its rollback does", async () => {
    const { calls, fetch } = server();
    const ts = tsQuery(['post', 7], fetch('ts'));
    await flush();
    calls[0]?.resolve({ liked: false });
    await flush();
    // What `Mutation(optimistic:)` lowers to: queryOptimistic, then queryRollback on a throw.
    const record = cache.optimistic(() =>
      cache.set<{ liked: boolean }>(['post', 7], (post) => (post ? { liked: true } : post)),
    );
    await flush();
    expect(ts.out.result.data).toEqual({ liked: true });
    cache.rollback(record);
    await flush();
    expect(ts.out.result.data).toEqual({ liked: false });
  });

  it("updateWhere takes in the client's keys it lacks, paints both caches, and a rollback restores the client's", async () => {
    const { calls, fetch } = server();
    // One key only TS reads (no Bloom entry), one only Bloom holds, one TS key of another user.
    const ts = tsQuery(['design', 'u1', 'ts'], fetch('ts'));
    client.setQueryData(['design', 'u2'], { theme: 'light' });
    cache.set(['design', 'u1', 'bloom'], { theme: 'light' });
    await flush();
    calls[0]?.resolve({ theme: 'light', bio: true });
    await flush();
    const u1 = (key: QueryKey) => key[0] === 'design' && key[1] === 'u1';
    const record = cache.optimistic(() =>
      cache.updateWhere<{ theme: string }>(u1, (design) => ({ ...design, theme: 'dark' })),
    );
    await flush();
    expect(ts.out.result.data).toEqual({ theme: 'dark', bio: true });
    expect(client.getQueryData(['design', 'u1', 'bloom'])).toEqual({ theme: 'dark' });
    expect(client.getQueryData(['design', 'u2'])).toEqual({ theme: 'light' });
    cache.rollback(record);
    await flush();
    // The pulled key was not the change's: it is restored, not removed.
    expect(ts.out.result.data).toEqual({ theme: 'light', bio: true });
    expect(client.getQueryData(['design', 'u1', 'ts'])).toEqual({ theme: 'light', bio: true });
    expect(cache.get(['design', 'u1', 'ts'])).toEqual({ theme: 'light', bio: true });
    expect(client.getQueryData(['design', 'u1', 'bloom'])).toEqual({ theme: 'light' });
    expect(calls).toHaveLength(1);
  });

  it('a .bloom cancel stops a TS read in flight', async () => {
    const { calls, fetch } = server();
    const bloom = bloomQuery(['me'], fetch('bloom'));
    tsQuery(['me'], fetch('ts'));
    await flush();
    cache.cancel({ key: ['me'] });
    await flush();
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(client.getQueryState(['me'])?.fetchStatus).toBe('idle');
    expect(bloom.view().isFetching).toBe(false);
  });
});

describe('@PagedQuery', () => {
  interface Page {
    readonly items: readonly string[];
    readonly next?: string;
  }

  function paged(fetch: (page: string | undefined, signal: AbortSignal) => Promise<Page>) {
    const observer = new PagedQueryObserver<Page, string | undefined>({
      key: ['market', 'feeds'],
      fetch,
      initialPage: undefined,
      nextPage: (last) => last.next,
      cache,
    });
    const stop = observer.subscribe(() => {});
    observer.sync();
    stops.push(stop);
    return observer;
  }

  it('shares InfiniteData with TS both ways: setQueryData edits, loadMore, invalidation', async () => {
    const answers: Record<string, Page> = {
      first: { items: ['a', 'b'], next: 'c2' },
      c2: { items: ['c'] },
    };
    const asked: (string | undefined)[] = [];
    const observer = paged(async (page) => {
      asked.push(page);
      return answers[page ?? 'first'] as Page;
    });
    await flush();
    await observer.handle.loadMore();
    expect(client.getQueryData<InfiniteData<Page>>(['market', 'feeds'])).toEqual({
      pages: [answers.first, answers.c2],
      pageParams: [undefined, 'c2'],
    });

    // marketplace.bloom's edit of one page, from TS.
    client.setQueryData<InfiniteData<Page>>(['market', 'feeds'], (old) =>
      old
        ? {
            ...old,
            pages: old.pages.map((p) => ({ ...p, items: p.items.filter((i) => i !== 'b') })),
          }
        : old,
    );
    expect(observer.view().pages.map((p) => p.items)).toEqual([['a'], ['c']]);

    // A TS invalidation reads every page held again, in order.
    answers.first = { items: ['a', 'b', 'z'], next: 'c2' };
    asked.length = 0;
    await client.invalidateQueries({ queryKey: ['market'] });
    await flush();
    expect(asked).toEqual([undefined, 'c2']);
    expect(observer.view().pages.map((p) => p.items)).toEqual([['a', 'b', 'z'], ['c']]);
    expect(client.getQueryData<PagedValue<Page, string>>(['market', 'feeds'])?.pages).toHaveLength(
      2,
    );
  });

  it('a TS useInfiniteQuery and a @PagedQuery of one key read it once', async () => {
    let requests = 0;
    const ts = new InfiniteQueryObserver<
      Page,
      Error,
      InfiniteData<Page>,
      QueryKey,
      string | undefined
    >(client, {
      queryKey: ['market', 'feeds'],
      queryFn: async () => {
        requests++;
        return { items: ['t'] };
      },
      initialPageParam: undefined,
      getNextPageParam: (last) => last.next,
    });
    const out: { data?: InfiniteData<Page> } = {};
    stops.push(ts.subscribe((r) => (out.data = r.data)));
    const observer = paged(async () => {
      requests++;
      return { items: ['b'] };
    });
    await flush();
    expect(requests).toBe(1);
    expect(observer.view().pages).toEqual(out.data?.pages);
  });

  it("TS cancelQueries stops a @PagedQuery's next page in flight", async () => {
    const { calls, fetch } = server();
    const observer = paged((page, signal) => fetch<Page>(page ?? 'first')(signal));
    await flush();
    calls[0]?.resolve({ items: ['a'], next: 'p2' });
    await flush();
    void observer.handle.loadMore().catch(() => {});
    expect(observer.view().isLoadingMore).toBe(true);
    await client.cancelQueries({ queryKey: ['market'] });
    expect(calls[1]?.signal.aborted).toBe(true);
    expect(observer.view().isLoadingMore).toBe(false);
  });
});

describe('install', () => {
  it("uninstall puts the client's methods back and stops listening", () => {
    const own = Object.keys(client);
    expect(Object.getOwnPropertyDescriptor(client, 'invalidateQueries') !== undefined).toBe(true);
    uninstall();
    expect(Object.keys(client)).toEqual(own.filter((k) => !k.endsWith('Queries') && k !== 'clear'));
    expect(client.getQueryCache().hasListeners()).toBe(false);
    // Reinstalled for afterEach's uninstall.
    uninstall = cache.install(client);
  });

  it('connectQueryClient before the cache loads installs it when it does', () => {
    jest.isolateModules(() => {
      const { connectQueryClient } = require('../query-client') as typeof import('../query-client');
      const other = new QueryClient();
      other.setQueryData(['me'], 'from TS');
      const disconnect = connectQueryClient(other);
      const { queryCache } = require('../query') as typeof import('../query');
      expect(queryCache.get(['me'])).toBe('from TS');
      disconnect();
      expect(queryCache.get(['me'])).toBeUndefined();
      expect(Object.getOwnPropertyDescriptor(other, 'invalidateQueries') !== undefined).toBe(false);
    });
  });
});
