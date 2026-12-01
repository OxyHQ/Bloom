import { resetEnvironmentForTests } from '../environment';
import { KeyedQueryObserver, PagedQueryObserver, QueryCache } from '../index';

/**
 * The keyed-query readers with no renderer, as the DOM renderer binds them: `setOptions` then
 * `sync()` per change of what the arguments read, `subscribe` for the view's signal, `dispose`
 * on unmount.
 */

let cache: QueryCache;
beforeEach(() => {
  resetEnvironmentForTests();
  cache = new QueryCache();
});
afterEach(() => cache.clear());

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

it('reads the key when subscribed and synced, and tells each change', async () => {
  const answer = deferred<string[]>();
  const observer = new KeyedQueryObserver({
    key: ['feed', 'a'],
    fetch: () => answer.promise,
    cache,
  });
  let told = 0;
  const stop = observer.subscribe(() => told++);
  observer.sync();
  expect(observer.view()).toMatchObject({ isLoading: true, isFetching: true });
  answer.resolve(['p1']);
  await answer.promise;
  await Promise.resolve();
  expect(observer.view()).toMatchObject({ value: ['p1'], isLoading: false, isFetching: false });
  expect(told).toBeGreaterThan(0);
  stop();
  observer.dispose();
});

it('follows a new key on update, keeping the previous value as a placeholder', async () => {
  const answers: Record<string, ReturnType<typeof deferred<string>>> = {
    a: deferred(),
    b: deferred(),
  };
  let id = 'a';
  const options = () => ({
    key: ['q', id],
    fetch: () => (answers[id] as ReturnType<typeof deferred<string>>).promise,
    keepsPrevious: true,
    cache,
  });
  const observer = new KeyedQueryObserver(options());
  const stop = observer.subscribe(() => {});
  observer.sync();
  answers.a?.resolve('A');
  await answers.a?.promise;
  await Promise.resolve();
  expect(observer.view().value).toBe('A');
  id = 'b';
  observer.setOptions(options());
  observer.sync();
  expect(observer.view()).toMatchObject({ value: 'A', isPlaceholder: true });
  answers.b?.resolve('B');
  await answers.b?.promise;
  await Promise.resolve();
  expect(observer.view()).toMatchObject({ value: 'B', isPlaceholder: false });
  stop();
  observer.dispose();
});

it('releases the key when its last listener stops: the fetch is cancelled', () => {
  let signal: AbortSignal | undefined;
  const observer = new KeyedQueryObserver({
    key: ['slow'],
    fetch: (s) => {
      signal = s;
      return new Promise<never>(() => {});
    },
    cache,
  });
  const stop = observer.subscribe(() => {});
  observer.sync();
  expect(signal?.aborted).toBe(false);
  stop();
  observer.dispose();
  expect(signal?.aborted).toBe(true);
});

it('reads pages and the next one with no renderer', async () => {
  const pages: Record<string, { items: string[]; next?: string }> = {
    first: { items: ['a'], next: 'n2' },
    n2: { items: ['b'] },
  };
  const observer = new PagedQueryObserver({
    key: ['posts'],
    fetch: async (page: string | undefined) =>
      pages[page ?? 'first'] as { items: string[]; next?: string },
    initialPage: undefined as string | undefined,
    nextPage: (last: { items: string[]; next?: string }) => last.next,
    cache,
  });
  const stop = observer.subscribe(() => {});
  observer.sync();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(observer.view()).toMatchObject({ hasMore: true, isLoadingMore: false });
  const more = observer.view().handle.loadMore();
  expect(observer.view().isLoadingMore).toBe(true);
  await more;
  expect(observer.view().pages.map((p) => p.items)).toEqual([['a'], ['b']]);
  expect(observer.view().hasMore).toBe(false);
  stop();
  observer.dispose();
});

/** A fetch per call, answered by hand; `calls` lists each with the key it was made for. */
function server<R>() {
  const calls: {
    key: string;
    signal: AbortSignal;
    resolve: (v: R) => void;
    reject: (e: unknown) => void;
  }[] = [];
  const fetch = (key: string) => (signal: AbortSignal) =>
    new Promise<R>((resolve, reject) => calls.push({ key, signal, resolve, reject }));
  return { calls, fetch };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

it('refetches a key with the fetch of a reader still on it, not one that moved away', async () => {
  const { calls, fetch } = server<string>();
  const options = (id: string) => ({ key: ['feed', id], fetch: fetch(id), cache });
  const first = new KeyedQueryObserver(options('a'));
  const second = new KeyedQueryObserver(options('a'));
  const stops = [first.subscribe(() => {}), second.subscribe(() => {})];
  first.sync();
  second.sync();
  calls[0]?.resolve('A');
  await flush();
  second.setOptions(options('b'));
  second.sync();
  calls[1]?.resolve('B');
  await flush();
  const refetched = cache.refetch({ key: ['feed', 'a'] });
  expect(calls.map((c) => c.key)).toEqual(['a', 'b', 'a']);
  calls[2]?.resolve('A2');
  await refetched;
  expect(cache.get(['feed', 'a'])).toBe('A2');
  expect(cache.get(['feed', 'b'])).toBe('B');
  for (const stop of stops) stop();
  first.dispose();
  second.dispose();
});

it('projects again when only the selector changes', () => {
  cache.set(
    ['items'],
    [
      { id: 1, category: 'a' },
      { id: 2, category: 'b' },
    ],
  );
  type Item = { id: number; category: string };
  const options = (category: string) => ({
    key: ['items'],
    fetch: async () => [] as Item[],
    staleTime: Number.POSITIVE_INFINITY,
    select: (raw: Item[]) => raw.filter((item) => item.category === category).map((i) => i.id),
    cache,
  });
  const observer = new KeyedQueryObserver(options('a'));
  const stop = observer.subscribe(() => {});
  observer.sync();
  expect(observer.view().value).toEqual([1]);
  const same = options('a');
  observer.setOptions(same);
  const once = observer.view().value;
  // The same selector on the same raw value keeps its projection.
  expect(observer.view().value).toBe(once);
  observer.setOptions(options('b'));
  observer.sync();
  expect(observer.view().value).toEqual([2]);
  stop();
  observer.dispose();
});

it('invalidation and refetch skip a disabled reader; its own refetch() still reads', async () => {
  const { calls, fetch } = server<string>();
  const options = (enabled: boolean) => ({ key: ['feed', 'x'], fetch: fetch('x'), enabled, cache });
  const observer = new KeyedQueryObserver(options(true));
  const stop = observer.subscribe(() => {});
  observer.sync();
  calls[0]?.resolve('X');
  await flush();
  observer.setOptions(options(false));
  observer.sync();
  cache.invalidate({ key: ['feed'] });
  cache.invalidate({ key: ['feed'] }, 'all');
  const refetched = cache.refetch({ key: ['feed'] });
  expect(calls).toHaveLength(1);
  await refetched;
  const done = observer.view().handle.refetch();
  expect(calls).toHaveLength(2);
  calls[1]?.resolve('X2');
  await done;
  expect(cache.get(['feed', 'x'])).toBe('X2');
  stop();
  observer.dispose();
});

it('a first read that failed is not loading, nor while it is read again (react-query keeps status error)', async () => {
  const { calls, fetch } = server<string>();
  const observer = new KeyedQueryObserver({
    key: ['broken'],
    fetch: fetch('broken'),
    retry: 0,
    cache,
  });
  const stop = observer.subscribe(() => {});
  observer.sync();
  expect(observer.view()).toMatchObject({ isLoading: true, isFetching: true });
  const failure = new Error('down');
  calls[0]?.reject(failure);
  await flush();
  expect(observer.view()).toMatchObject({ isLoading: false, isFetching: false, error: failure });
  const again = observer.view().handle.refetch();
  expect(observer.view()).toMatchObject({ isLoading: false, isFetching: true, error: failure });
  calls[1]?.resolve('ok');
  await again;
  expect(observer.view()).toMatchObject({ isLoading: false, value: 'ok', error: undefined });
  stop();
  observer.dispose();
});

describe('a next page in flight', () => {
  type Page = { items: string[]; next?: string };
  function paged() {
    const { calls, fetch } = server<Page>();
    const observer = new PagedQueryObserver({
      key: ['posts'],
      fetch: (page: string | undefined, signal: AbortSignal) => fetch(page ?? 'first')(signal),
      initialPage: undefined as string | undefined,
      nextPage: (last: Page) => last.next,
      cache,
    });
    const stop = observer.subscribe(() => {});
    observer.sync();
    return { calls, observer, stop };
  }

  it('is aborted by cancel, and its late answer is dropped', async () => {
    const { calls, observer, stop } = paged();
    calls[0]?.resolve({ items: ['a'], next: 'n2' });
    await flush();
    const more = observer.view().handle.loadMore();
    expect(observer.view().isLoadingMore).toBe(true);
    cache.cancel({ key: ['posts'] });
    expect(calls[1]?.signal.aborted).toBe(true);
    expect(observer.view().isLoadingMore).toBe(false);
    // A fetch that ignores its signal still answers: nothing is appended.
    calls[1]?.resolve({ items: ['b'] });
    await more;
    expect(observer.view().pages.map((p) => p.items)).toEqual([['a']]);
    stop();
    observer.dispose();
  });

  it('is aborted when the last reader leaves', async () => {
    const { calls, observer, stop } = paged();
    calls[0]?.resolve({ items: ['a'], next: 'n2' });
    await flush();
    const more = observer.view().handle.loadMore();
    stop();
    observer.dispose();
    expect(calls[1]?.signal.aborted).toBe(true);
    calls[1]?.resolve({ items: ['b'] });
    await more;
    expect(cache.get<{ pages: Page[] }>(['posts'])?.pages.map((p) => p.items)).toEqual([['a']]);
  });
});

describe('nextPage', () => {
  type Page = { items: string[]; next?: string };

  // Mention's jobs/[id]/applications: a cursor already read ends the pages (getNextPageParam's
  // `pageParams`), as a server that loops its cursor would read forever.
  it("gets TanStack's getNextPageParam arguments: the last page's param and every page's", async () => {
    const answers: Record<string, Page> = {
      first: { items: ['a'], next: 'n2' },
      n2: { items: ['b'], next: 'n2' },
    };
    const seen: unknown[][] = [];
    const observer = new PagedQueryObserver({
      key: ['applications'],
      fetch: async (page: string | undefined) => answers[page ?? 'first'] as Page,
      initialPage: undefined as string | undefined,
      nextPage: (last: Page, pages, lastParam, params) => {
        seen.push([pages.length, lastParam, [...params]]);
        return last.next !== undefined && !params.includes(last.next) ? last.next : undefined;
      },
      cache,
    });
    const stop = observer.subscribe(() => {});
    observer.sync();
    await flush();
    expect(observer.view().hasMore).toBe(true);
    await observer.view().handle.loadMore();
    const view = observer.view();
    expect(view.pages.map((p) => p.items)).toEqual([['a'], ['b']]);
    expect(view.pageParams).toEqual([undefined, 'n2']);
    expect(view.hasMore).toBe(false);
    expect(seen).toContainEqual([1, undefined, [undefined]]);
    expect(seen).toContainEqual([2, 'n2', [undefined, 'n2']]);
    stop();
    observer.dispose();
  });
});
