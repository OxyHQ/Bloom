import { useEffect, useRef, useSyncExternalStore } from 'react';

import {
  type KeyedQueryOptions,
  KeyedQueryObserver,
  type KeyedQueryView,
  type PagedQueryOptions,
  PagedQueryObserver,
  type PagedQueryView,
} from './query-observer';

export type {
  KeyedQueryOptions,
  KeyedQueryView,
  PagedQueryHandle,
  PagedQueryOptions,
  PagedQueryView,
  PagedValue,
  QueryHandle,
} from './query-observer';

/**
 * React's binding of the keyed-query readers (`query-observer.ts`): one
 * observer per view, given each render's options, its effects applied after
 * the render commits. The DOM renderer binds the same observers to signals.
 */

/**
 * `@Query(key:, …) var x: T = { signal in … }`: the key's value, read when
 * it is missing or stale, and the state of its reads.
 */
export function useKeyedQuery<R, T = R>(options: KeyedQueryOptions<R, T>): KeyedQueryView<T> {
  const ref = useRef<KeyedQueryObserver<R, T> | undefined>(undefined);
  if (!ref.current) ref.current = new KeyedQueryObserver(options);
  const observer = ref.current;
  observer.setOptions(options);
  useSyncExternalStore(observer.subscribe, observer.state, observer.state);
  useEffect(() => {
    observer.sync();
  });
  useEffect(() => () => observer.dispose(), [observer]);
  return observer.view();
}

/**
 * `@PagedQuery(key:, initialPage:, nextPage:) var x: Page = { page, signal in … }`:
 * the key's pages, the first read when missing or stale, the next by `loadMore()`.
 * A refetch reads again as many pages as are held, in order.
 */
export function usePagedQuery<T, P>(options: PagedQueryOptions<T, P>): PagedQueryView<T, P> {
  const ref = useRef<PagedQueryObserver<T, P> | undefined>(undefined);
  if (!ref.current) ref.current = new PagedQueryObserver(options);
  const observer = ref.current;
  observer.setOptions(options);
  useSyncExternalStore(observer.subscribe, observer.state, observer.state);
  useSyncExternalStore(observer.subscribe, observer.loading, () => false);
  useEffect(() => {
    observer.sync();
  });
  useEffect(() => () => observer.dispose(), [observer]);
  return observer.view();
}
