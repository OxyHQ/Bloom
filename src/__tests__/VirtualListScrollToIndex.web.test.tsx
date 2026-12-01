/**
 * @jest-environment jsdom
 */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Platform } from 'react-native';

import { VirtualList, type VirtualListHandle } from '../list/index.web';
import { TopEdgeProvider, useClaimTopEdge } from '../layout/top-edge';

// `scrollToIndex` on the web: the window virtualizer scrolls its scroller to the item's row, below
// the header that overlaps the list (none here). jsdom lays nothing out: every box is a 100px row
// at the top of a page 100 rows tall.
const ROW_HEIGHT = 100;

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface Row {
  id: string;
}
const rows = (count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: String(i) }));

let container: HTMLDivElement;
let root: Root;
let scrollTo: jest.SpyInstance;

beforeEach(() => {
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    (): DOMRect =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 600,
        bottom: ROW_HEIGHT,
        width: 600,
        height: ROW_HEIGHT,
        toJSON: () => ({}),
      }) as DOMRect,
  );
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(ROW_HEIGHT);
  // The page as tall as its rows, so the scroll is not clamped at 0.
  jest.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(100 * ROW_HEIGHT);
  scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  jest.restoreAllMocks();
});

function mountList(props: Partial<React.ComponentProps<typeof VirtualList<Row>>> = {}) {
  const ref = React.createRef<VirtualListHandle>();
  act(() => {
    root.render(
      <VirtualList<Row>
        ref={ref}
        data={rows(60)}
        estimatedItemSize={ROW_HEIGHT}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <span>{item.id}</span>}
        {...props}
      />,
    );
  });
  return ref;
}

/** The last `window.scrollTo` options. */
const lastCall = () => scrollTo.mock.lastCall?.[0] as ScrollToOptions | undefined;
const lastTop = () => lastCall()?.top;

it('scrolls the window to the item’s row, smoothly unless told not to', () => {
  const ref = mountList();
  act(() => ref.current!.scrollToIndex({ index: 10, animated: false }));
  expect(lastTop()).toBe(10 * ROW_HEIGHT);
  expect(lastCall()).toMatchObject({ behavior: 'auto' });
  act(() => ref.current!.scrollToIndex({ index: 4 }));
  expect(lastTop()).toBe(4 * ROW_HEIGHT);
  expect(lastCall()).toMatchObject({ behavior: 'smooth' });
});

it('scrolls a grid to the row that holds the item', () => {
  const ref = mountList({ numColumns: 2 });
  act(() => ref.current!.scrollToIndex({ index: 9, animated: false }));
  expect(lastTop()).toBe(4 * ROW_HEIGHT);
});

it('ignores an index past the rows', () => {
  const ref = mountList({ data: rows(3) });
  scrollTo.mockClear();
  act(() => ref.current!.scrollToIndex({ index: 7, animated: false }));
  expect(scrollTo).not.toHaveBeenCalled();
});

it('rests the item below the header that overlaps the list, where a sticky row pins', () => {
  // An app bar 80px tall over the page's top edge, as a Screen's header claims it.
  function AppBar() {
    useClaimTopEdge(80);
    return null;
  }
  const os = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  const ref = React.createRef<VirtualListHandle>();
  try {
    act(() => {
      root.render(
        <TopEdgeProvider>
          <AppBar />
          <VirtualList<Row>
            ref={ref}
            data={rows(60)}
            estimatedItemSize={ROW_HEIGHT}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <span>{item.id}</span>}
          />
        </TopEdgeProvider>,
      );
    });
    act(() => ref.current!.scrollToIndex({ index: 10, animated: false }));
    expect(lastTop()).toBe(10 * ROW_HEIGHT - 80);
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
  }
});
