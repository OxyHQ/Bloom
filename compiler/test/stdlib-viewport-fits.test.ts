/**
 * @jest-environment node
 *
 * `Viewport.fits(width)` (stdlib/Bloom/runtime.ts's `viewportFits`): a window at least `width` CSS pixels wide, one
 * `min-width` media query per threshold, whose crossing tells the window's own listener (`observeViewport`), so a view
 * that asked is drawn again (AppShell's capacity collapse: the sidebar folds to its rail under its own sum of widths).
 */

type Listener = () => void;

function media(width: { value: number }) {
  const lists = new Map<string, { matches: boolean; listeners: Listener[] }>();
  const queries: string[] = [];
  const match = (query: string) => {
    queries.push(query);
    const min = Number(/min-width:\s*(\d+(?:\.\d+)?)px/.exec(query)?.[1] ?? 0);
    let list = lists.get(query);
    if (!list) {
      list = { matches: width.value >= min, listeners: [] };
      lists.set(query, list);
    }
    const entry = list;
    return {
      get matches() {
        return width.value >= min;
      },
      addEventListener: (_: string, listener: Listener) => entry.listeners.push(listener),
    };
  };
  const resize = (next: number) => {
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
  // Each query the window answers tells the listener: the two of `observeViewport` and the two thresholds asked.
  expect(changes).toBe(4);
});

test('without media queries (a test document) everything fits', () => {
  const runtime =
    require('../../stdlib/Bloom/runtime') as typeof import('../../stdlib/Bloom/runtime');
  expect(runtime.viewportFits(1246)).toBe(true);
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
