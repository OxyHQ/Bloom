/**
 * The language's `VirtualList` (Bloom `VirtualList`, and Bloom's `ScreenPager` when it pages), a
 * module apart from the rows and lists (list.tsx) and re-exported by `@oxy.so/bloom-language/list`:
 * a page that draws a `VirtualList` carries none of the rows' or lists' renderers, nor the Bloom
 * components they draw (Mention's boot chunk, `__tests__/boot-chunk.test.ts`).
 */
import {
  createElement,
  isValidElement,
  useCallback,
  useEffect,
  useRef,
  type ReactElement,
} from 'react';
import type { ViewStyle } from 'react-native';
import { VirtualList as BloomVirtualList, type VirtualListHandle } from '@oxy.so/bloom/list';
import { ScreenPager, type ScreenPagerHandle } from '@oxy.so/bloom/screen';

import { type Binding, refreshing } from '../binding';
import { withRoom } from '../chrome/safe-area-inset';
import { DISMISS_MODE, containerStyle } from '../chrome/scroll-view-host';
import { Node, type Child } from '../node';
import { type ControlDraw, type ControlRenderer, defineControl } from './draw';
import type {
  VirtualListRow,
  VirtualListRowFn,
  VirtualListScrollPosition,
  VirtualListView,
} from './list';

/**
 * Bloom `VirtualList`: `row` draws each item from FlashList's `renderItem`
 * argument (`{ item, index }`), as a view or as the element FlashList's own
 * `renderItem` returns; keep it stable (module scope, or a `useCallback`): the
 * list's `renderItem` keeps its identity while `row` does.
 */
export function VirtualList<T>(
  data: readonly T[] | null | undefined,
  row: VirtualListRowFn<T>,
): VirtualListView<T> {
  defineControl('virtualList', virtualList);
  return new Node('virtualList', { data, row }, []);
}

/** A header container that keeps to its content (`.headerFitsContent()`): one object for every list. */
const HEADER_FITS_CONTENT: ViewStyle = Object.freeze({
  flexGrow: 0,
  flexShrink: 0,
  alignSelf: 'stretch',
});

interface LanguageVirtualListProps {
  readonly row: VirtualListRowFn<unknown>;
  readonly draw: Pick<ControlDraw, 'render' | 'embed' | 'palette'>;
  /** `.scrollPosition(id:)`: a request, the row whose id is written scrolled to the top. */
  readonly position: Binding<unknown> | undefined;
  readonly idOf: (item: never, index: number) => unknown;
  readonly [prop: string]: unknown;
}

/**
 * Bloom's `VirtualList` with a `renderItem` that keeps its identity while
 * `row` and the list's palette do, as an app's `useCallback` does: the engine
 * re-renders a row only when its item changes, or the theme (its rows paint
 * from the list's tree). The latest renderer draws a view, in the list's
 * environment; an element (FlashList's own `renderItem`) is the row as it is,
 * a language root (`toElement(chain)`) drawn as part of the list's tree, so a
 * row has no boundary of its own.
 */
function LanguageVirtualList({
  row,
  draw,
  position,
  idOf,
  ...props
}: LanguageVirtualListProps): ReactElement {
  const latest = useRef(draw);
  latest.current = draw;
  const list = useRef<VirtualListHandle>(null);
  // `.scrollPosition(id:)` on a list that does not page is a request, as on Kotlin: the row whose
  // id is written scrolls to the top (animated, the header above it), then the list writes `none`
  // back, so writing the same id again scrolls again. An id no row has yet waits for the rows.
  const target = position?.[0];
  const write = position?.[1];
  const data = props.data as readonly unknown[] | null | undefined;
  useEffect(() => {
    if (target === undefined || target === null || !data) return;
    const index = data.findIndex((item, at) => Object.is(idOf(item as never, at), target));
    if (index < 0) return;
    // `scrollToIndex` is Bloom 24.3.0's; the peer allows 24.1.0, so an older Bloom skips it.
    const handle = list.current;
    if (typeof handle?.scrollToIndex === 'function') handle.scrollToIndex({ index });
    else if (handle) warnNoScrollToIndex();
    write?.(undefined);
  }, [target, data, idOf, write]);
  const renderItem = useCallback(
    (info: VirtualListRow<unknown>) => {
      const out = row(info);
      return (
        isValidElement(out) ? latest.current.embed(out) : latest.current.render(out)
      ) as ReactElement | null;
    },
    // The palette renews the rows a theme switch repaints; `latest` hands them the renderer that paints with it.
    [row, draw.palette],
  );
  return createElement(BloomVirtualList as never, { ...props, ref: list, renderItem });
}

let warnedNoScrollToIndex = false;

/** A Bloom older than 24.3.0 has no `VirtualListHandle.scrollToIndex`: said once, in development. */
function warnNoScrollToIndex(): void {
  if (process.env.NODE_ENV === 'production' || warnedNoScrollToIndex) return;
  warnedNoScrollToIndex = true;
  console.warn(
    "[Bloom language] VirtualList's .scrollPosition(id:) did not scroll: this @oxy.so/bloom's VirtualList has no scrollToIndex. It needs @oxy.so/bloom 24.3.0 or later.",
  );
}

const EMPTY: readonly unknown[] = Object.freeze([]);

/** An item's id, as the engine keys it with no `.itemKey`: its `id`, else its index. */
function itemId(item: unknown, index: number): unknown {
  const id = (item as { id?: unknown } | null | undefined)?.id;
  return id ?? index;
}

interface LanguagePagerProps {
  readonly data: readonly unknown[];
  readonly idOf: (item: never, index: number) => unknown;
  readonly position: Binding<unknown> | undefined;
  readonly onEndReached: (() => void) | undefined;
  readonly onEndReachedThreshold: number | undefined;
  readonly row: VirtualListRowFn<unknown>;
  readonly draw: Pick<ControlDraw, 'render' | 'embed' | 'palette'>;
  readonly [prop: string]: unknown;
}

/**
 * A paging `VirtualList` (`.scrollTargetBehavior(.paging)`): Bloom's `ScreenPager`, a row a page.
 * Its `.scrollPosition(id:)` is written with the id of the page it settles on, and a page whose
 * id the app writes is scrolled to. Rows draw as `LanguageVirtualList`'s do.
 */
function LanguagePager({
  data,
  idOf,
  position,
  onEndReached,
  onEndReachedThreshold,
  row,
  draw,
  ...props
}: LanguagePagerProps): ReactElement {
  const pager = useRef<ScreenPagerHandle>(null);
  const latest = useRef(draw);
  latest.current = draw;
  const id = useCallback((item: unknown, index: number) => idOf(item as never, index), [idOf]);
  const renderItem = useCallback(
    ({ item, index }: { item: unknown; index: number }) => {
      const out = row({ item, index } as VirtualListRow<unknown>);
      return isValidElement(out) ? latest.current.embed(out) : latest.current.render(out);
    },
    [row, draw.palette],
  );
  // The id the pager last settled on or scrolled to: a write of it is the pager's own.
  const settled = useRef<unknown>(undefined);
  const write = position?.[1];
  const onIndexChange = useCallback(
    (index: number) => {
      if (index >= data.length) return;
      const next = id(data[index], index);
      if (Object.is(next, settled.current)) return;
      settled.current = next;
      write?.(next);
    },
    [data, id, write],
  );
  const target = position?.[0];
  useEffect(() => {
    if (target === undefined || target === null || Object.is(target, settled.current)) return;
    const index = data.findIndex((item, at) => Object.is(id(item, at), target));
    if (index < 0) return;
    settled.current = target;
    pager.current?.scrollToIndex(index);
  }, [target, data, id]);
  return createElement(ScreenPager as never, {
    ...props,
    ref: pager,
    data,
    keyExtractor: (item: unknown, index: number) => String(id(item, index)),
    renderItem,
    onIndexChange,
    onEndReached,
    onEndReachedThreshold,
  });
}

/** Bloom `VirtualList`: its rows drawn by `row`, a page each when it pages. */
const virtualList: ControlRenderer = (d) => {
  const { data, row } = d.node.props as {
    data: readonly unknown[] | null | undefined;
    row: VirtualListRowFn<unknown>;
  };
  const props = d.props();
  const header = d.own('headerContent')?.value;
  const footer = d.own('footerContent')?.value;
  const empty = d.own('emptyState')?.value as Child | undefined;
  const end = d.own('onEndReached');
  const refresh = d.own('refreshable')?.value;
  const dismiss = d.own('scrollDismissesKeyboard')?.value;
  // `.scrollTargetBehavior(.paging)`: one row a page, Bloom's ScreenPager.
  if (d.own('scrollTargetBehavior')?.value === 'paging') {
    return d.component(LanguagePager, {
      ...d.props(),
      data: data ?? EMPTY,
      idOf: d.own('itemKey')?.value ?? itemId,
      position: (d.own('scrollPosition')?.value as VirtualListScrollPosition | undefined)?.id,
      onEndReached: end?.value,
      onEndReachedThreshold: end?.threshold,
      row,
      draw: d,
    });
  }
  Object.assign(props, d.own('tuning')?.value, {
    data,
    keyExtractor: d.own('itemKey')?.value,
    getItemType: d.own('itemType')?.value,
    estimatedItemSize: d.own('estimatedItemSize')?.value,
    numColumns: d.own('columns')?.value,
    overrideItemLayout: d.own('itemLayout')?.value,
    stickyHeaderIndices: d.own('stickyIndices')?.value,
    restorationKey: d.own('restorationKey')?.value,
    screen: d.own('screen')?.value,
    scrollbar: d.own('scrollbar')?.value,
    keyboardShouldPersistTaps: d.own('keyboardTaps')?.value,
    keyboardDismissMode: dismiss === undefined ? undefined : DISMISS_MODE[dismiss],
    ListHeaderComponent: header === undefined ? undefined : (d.render(header) as ReactElement),
    ListHeaderComponentStyle:
      d.own('headerFitsContent') === undefined ? undefined : HEADER_FITS_CONTENT,
    ListFooterComponent: footer === undefined ? undefined : (d.render(footer) as ReactElement),
    ListEmptyComponent: empty === undefined ? undefined : (d.render(empty) as ReactElement),
  });
  if (end !== undefined) {
    props.onEndReached = end.value;
    props.onEndReachedThreshold = end.threshold;
  }
  if (refresh !== undefined) Object.assign(props, refreshing(refresh));
  // Its content margins and gap, as every scroll of the language's, then the
  // room for views pinned at its edges.
  const container = withRoom(containerStyle(d.node, d.own('spacing')?.value), d.room);
  if (container !== undefined) props.contentContainerStyle = container;
  props.row = row;
  props.draw = d;
  props.position = (d.own('scrollPosition')?.value as VirtualListScrollPosition | undefined)?.id;
  props.idOf = d.own('itemKey')?.value ?? itemId;
  return d.component(LanguageVirtualList, props);
};
