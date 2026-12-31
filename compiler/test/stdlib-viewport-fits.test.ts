/**
 * @jest-environment node
 *
 * `Viewport.fits(width)` (stdlib/Bloom/runtime.ts's `viewportFits`): a window at least `width` CSS pixels wide, one
 * `min-width` media query per threshold, whose crossing tells the window's own listener (`observeViewport`), so a view
 * that asked is drawn again (AppShell's capacity collapse: the sidebar folds to its rail under its own sum of widths).
 */

type Listener = () => void;

function media(width: { value: number }, height = 844) {
  const lists = new Map<string, { matches: boolean; listeners: Listener[] }>();
  const queries: string[] = [];
  const match = (query: string) => {
    queries.push(query);
    const min = Number(/min-(?:width|height):\s*(\d+(?:\.\d+)?)px/.exec(query)?.[1] ?? 0);
    const fits = () => (query.includes('min-height') ? height : width.value) >= min;
    let list = lists.get(query);
    if (!list) {
      list = { matches: fits(), listeners: [] };
      lists.set(query, list);
    }
    const entry = list;
    return {
      get matches() {
        return fits();
      },
      addEventListener: (_: string, listener: Listener) => entry.listeners.push(listener),
    };
  };
  const resize = (next: number, nextHeight = height) => {
    height = nextHeight;
    width.value = next;
    for (const list of lists.values()) for (const listener of list.listeners) listener();
  };
  return { match, queries, resize };
}

afterEach(() => {
  delete (globalThis as { matchMedia?: unknown }).matchMedia;
  jest.resetModules();
});

test('a window fits a width it is at least as wide as, through one media query per threshold', () => {
  const width = { value: 1245 };
  const m = media(width);
  (globalThis as { matchMedia?: unknown }).matchMedia = m.match;
  const runtime =
    require('../../stdlib/Bloom/runtime') as typeof import('../../stdlib/Bloom/runtime');
  let changes = 0;
  runtime.observeViewport(() => {
    changes += 1;
  });
  expect(runtime.viewportFits(1246)).toBe(false);
  expect(runtime.viewportFits(1024)).toBe(true);
  expect(runtime.viewportFits(1246)).toBe(false);
  // Asked twice, the 1246 threshold is one query.
  expect(m.queries.filter((q) => q === '(min-width: 1246px)')).toHaveLength(1);
  m.resize(1246);
  expect(runtime.viewportFits(1246)).toBe(true);
  // The standard width and an identical user threshold share the same query.
  expect(m.queries.filter((q) => q === '(min-width: 1024px)')).toHaveLength(1);
  expect(changes).toBe(1);
  m.resize(1247);
  expect(changes).toBe(1);
  m.resize(640);
  expect(changes).toBe(2);
  expect(runtime.viewportWide()).toBe(false);
  expect(runtime.viewportRegular()).toBe(false);
  m.resize(1246);
  expect(changes).toBe(3);
});

test('width and height can observe the same threshold independently through rotation', () => {
  const m = media({ value: 844 }, 390);
  (globalThis as { matchMedia?: unknown }).matchMedia = m.match;
  const runtime =
    require('../../stdlib/Bloom/runtime') as typeof import('../../stdlib/Bloom/runtime');
  const change = jest.fn();
  runtime.observeViewport(change);
  expect(runtime.viewportFits(480)).toBe(true);
  expect(runtime.viewportFitsHeight(480)).toBe(false);
  expect(runtime.viewportFitsHeight(480)).toBe(false);
  m.resize(390, 844);
  expect(runtime.viewportFits(480)).toBe(false);
  expect(runtime.viewportFitsHeight(480)).toBe(true);
  expect(m.queries.filter((q) => q === '(min-height: 480px)')).toHaveLength(1);
  expect(change).toHaveBeenCalledTimes(1);
  m.resize(844, 390);
  expect(change).toHaveBeenCalledTimes(2);
});

test('without media queries (a test document) everything fits', () => {
  const runtime =
    require('../../stdlib/Bloom/runtime') as typeof import('../../stdlib/Bloom/runtime');
  expect(runtime.viewportFits(1246)).toBe(true);
  expect(runtime.viewportFitsHeight(480)).toBe(true);
});

test('a screen with no pointer at all is a TV, and a window without media queries is none', () => {
  const runtime =
    require('../../stdlib/Bloom/runtime') as typeof import('../../stdlib/Bloom/runtime');
  expect(runtime.viewportTv()).toBe(false);
  (globalThis as { matchMedia?: unknown }).matchMedia = (query: string) => ({
    matches: query === '(pointer: none)',
  });
  expect(runtime.viewportTv()).toBe(true);
  (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false });
  expect(runtime.viewportTv()).toBe(false);
});
