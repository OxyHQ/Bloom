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
