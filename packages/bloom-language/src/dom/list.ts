// `VirtualList(items) { row in … }` on the DOM (ADR 0004): the rows of a list, kept by their key as `for` keeps
// them (`$each`), in a column that scrolls. The browser does the virtualising: every row is `content-visibility:
// auto`, so one off screen is neither laid out nor painted, and `.estimatedItemSize` is the size it holds until
// it is seen. `.headerContent`, `.footerContent` and `.emptyState` are views at the list's ends; `.onEndReached`
// runs once each time the scroll reaches the end of a list that has grown since.

import { $each, bind, type Child, el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { $signal, $v, type Getter, onCleanup, untrack, type Value } from './reactive';

/** What a row closure is given: its item and its place in the list. */
export interface ListRow<T> {
  readonly item: T;
  readonly index: number;
}

/** How near the end counts as reaching it, in px. */
const END_REACH = 240;

export function VirtualList<T>(
  items: Value<readonly T[]>,
  row: (row: ListRow<T>) => Node,
): BloomElement {
  const e: BloomElement = el('div', 'bl-vlist');
  const header = el('div', 'bl-vlist-header');
  const body = el('div', 'bl-vlist-body');
  const empty = el('div', 'bl-vlist-empty');
  const footer = el('div', 'bl-vlist-footer');
  header.hidden = footer.hidden = empty.hidden = true;
  e.append(header, body, empty, footer);
  let key: ((item: T, index: number) => unknown) | undefined;
  let reached: (() => unknown) | undefined;
  let reachedAt = -1;
  // The rows start once the node's own chain has been applied (its `.itemKey` is read when a row is first kept), a
  // microtask after it is built.
  const [started, start] = $signal(false);
  queueMicrotask(() => start(true));
  const list = () => (started() ? ($v(items) ?? []) : []);
  // A row is built once for its key: it reads its item and index as they are then, so a move redraws nothing.
  const build = (item: Getter<T>, index: Getter<number>): Node =>
    untrack(() => row({ item: item(), index: index() }));
  insert(body, $each(list, build, (item, index) => (key ? key(item(), index()) : item())) as Child);
  // The empty state shows while there are no rows.
  const toggleEmpty = () => {
    const none = list().length === 0;
    empty.hidden = !none || empty.childNodes.length === 0;
    body.hidden = none;
  };
  const observe = new MutationObserver(toggleEmpty);
  observe.observe(body, { childList: true });
  toggleEmpty();
  onCleanup(() => observe.disconnect());
  const check = () => {
    if (!reached) return;
    const left = e.scrollHeight - e.scrollTop - e.clientHeight;
    const count = list().length;
    if (left <= END_REACH && count !== reachedAt) {
      reachedAt = count;
      void reached();
    }
  };
  e.addEventListener('scroll', check, { passive: true });
  const view = (target: HTMLElement) => (content: Child) => {
    insert(target, content);
    target.hidden = false;
    toggleEmpty();
  };
  e.$own = {
    ...e.$own,
    headerContent: view(header),
    footerContent: view(footer),
    emptyState: view(empty),
    itemKey: (k: (item: T, index: number) => unknown) => {
      key = k;
    },
    estimatedItemSize: (v: Value<number>) => e.style.setProperty('--bl-vlist-item', `${$v(v)}px`),
    onEndReached: (action: () => unknown) => {
      reached = action;
      queueMicrotask(check);
    },
    contentMargins: (v: Value<string | number>) => {
      const px = $v(v);
      e.style.padding = typeof px === 'number' ? `${px}px` : `var(--space-${px}, ${px})`;
    },
    // `.scrollPosition(id: $current)`: the row whose id is written there scrolls to the top, then `none` is written back, so
    // writing the same id again scrolls again; an id no row has yet waits for the rows.
    scrollPosition: (
      position: Value<{
        readonly id: readonly [Value<string | null | undefined>, (id: string | null) => unknown];
      }>,
    ) => {
      const [current, write] = $v(position).id;
      const seek = () => {
        const id = $v(current);
        if (id == null || id === 'none') return;
        const target = [...body.querySelectorAll<HTMLElement>('[data-bl-id]')].find(
          (n) => n.dataset.blId === String(id),
        );
        if (!target) return;
        e.scrollTo({ top: target.offsetTop - body.offsetTop, behavior: 'smooth' });
        void write(null);
      };
      bind(current, seek);
      const waiting = new MutationObserver(seek);
      waiting.observe(body, { childList: true, subtree: true });
      onCleanup(() => waiting.disconnect());
    },
    // What the list keeps of a host's: where it restores to, whether it grows in a screen, and its edges.
    contentGrows: () => {},
    itemType: () => {},
    columns: () => {},
    itemLayout: () => {},
    refreshable: () => {},
    stickyIndices: () => {},
    restorationKey: () => {},
    headerFitsContent: () => {},
    tuning: () => {},
    screen: () => {},
    scrollbar: () => {},
    scrollTargetBehavior: () => {},
    scrollDismissesKeyboard: () => {},
    keyboardTaps: () => {},
  };
  return e;
}
