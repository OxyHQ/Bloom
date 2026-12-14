/** @jest-environment jsdom */
// A view that fills the height (`.frame(height: .full)`, `.frame(maxHeight: .full)`) and a paging list (`.scrollTargetBehavior(.paging)`), on the DOM:
// the stacks around them fill their column too, a screen whose content fills the height is its host's height and its list scrolls by itself, and a
// paging list is the screen's pages in the flow of its host's scroller (the document, a pane), which snaps while it is shown, with its position both
// ways. jsdom lays nothing out: the classes and attributes the runtime sets and the rules `nodes.css` gives them are what is asserted here; which page
// crosses the scroller's middle is said through a stand-in `IntersectionObserver`.

import {
  $signal,
  HStack,
  m$frame,
  m$itemKey,
  m$scrollPosition,
  m$scrollTargetBehavior,
  mount,
  Text,
  VirtualList,
  VStack,
  ZStack,
} from '../index';

const flush = () => Promise.resolve();

// One line, and no padding inside parentheses: the rules as written, whatever Biome's line breaks.
const css = () =>
  (
    require('node:fs').readFileSync(
      require('node:path').join(__dirname, '../nodes.css'),
      'utf8',
    ) as string
  )
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')')
    .replace(/, \)/g, ')');

describe('a view that fills the height', () => {
  it('fills with `height: .full` as with `maxHeight: .full`, and makes the stacks around it tall up to one with a height of its own', () => {
    const fill = m$frame(Text('reel'), { width: 'full', height: 'full' });
    expect(fill.classList.contains('bl-fill-h')).toBe(true);
    expect(m$frame(Text('a'), { maxHeight: 'full' }).classList.contains('bl-fill-h')).toBe(true);
    expect(m$frame(Text('a'), 'full', 'full').classList.contains('bl-fill-h')).toBe(true);
    expect(m$frame(Text('a'), { height: 44 }).classList.contains('bl-fill-h')).toBe(false);

    const inner = HStack(fill);
    const middle = ZStack(inner);
    const sized = m$frame(VStack(middle), { height: 320 });
    const outer = VStack(sized);
    expect(inner.classList.contains('bl-tall')).toBe(true);
    expect(middle.classList.contains('bl-tall')).toBe(true);
    // A stack with a height of its own stops it: what is around it keeps its own height.
    expect(sized.classList.contains('bl-own-h')).toBe(true);
    expect(sized.classList.contains('bl-tall')).toBe(false);
    expect(outer.classList.contains('bl-tall')).toBe(false);
  });

  it('marks the stacks around it when its frame comes after it is in them', () => {
    const view = Text('late');
    const column = VStack(view);
    expect(column.classList.contains('bl-tall')).toBe(false);
    m$frame(view, { maxHeight: 'full' });
    expect(column.classList.contains('bl-tall')).toBe(true);
  });

  it('takes the room its column has left, the row’s or the cell’s height, as every stack around it does', () => {
    const sheet = css();
    expect(sheet).toMatch(
      /:is\(\.bl-v, \.bl-top-toolbar-screen, \.bl-top-toolbar-viewport, \.bl-bottom-toolbar-screen, \.bl-bottom-toolbar-viewport\) > :is\(\.bl-fill-h, \.bl-tall\) \{\s*flex-grow: 1;\s*flex-shrink: 1;/,
    );
    expect(sheet).toMatch(
      /\.bl-h > :is\(\.bl-fill-h, \.bl-tall\),\s*\.bl-z > \.bl-tall \{\s*align-self: stretch;/,
    );
  });

  it('is a scroller that scrolls by itself at the height of its room, in a screen too: it has no height of its own', () => {
    const sheet = css();
    expect(sheet).toMatch(
      /:is\(\.bl-vlist, \.bl-scroll\):is\(\.bl-fill-h, \.bl-tall\) \{\s*flex: 1 1 0;\s*min-height: 0;/,
    );
    // The rule that puts a screen's lists in the flow of whatever scrolls the screen leaves it out.
    expect(sheet).toMatch(
      /:is\(\.bl-top-toolbar-screen, \.bl-bottom-toolbar-screen\) :is\(\.bl-vlist, \.bl-scroll\):not\(\[style\*="height"\], \.bl-fill-h, \.bl-tall, \.bl-scroll-area-horizontal\) \{\s*flex: 1 0 auto;\s*overflow: visible;/,
    );
  });
});

describe('a paging list', () => {
  const reels = (ids: string[]) => ids.map((id) => ({ id }));

  /** The observers the list makes: what each was given and the rows it watches, so a test can say a row crossed the scroller's middle. */
  class FakeObserver {
    static made: FakeObserver[] = [];
    readonly watched = new Set<Element>();
    constructor(
      readonly report: (entries: Partial<IntersectionObserverEntry>[]) => void,
      readonly options: IntersectionObserverInit = {},
    ) {
      FakeObserver.made.push(this);
    }
    observe(target: Element) {
      this.watched.add(target);
    }
    unobserve(target: Element) {
      this.watched.delete(target);
    }
    disconnect() {
      this.watched.clear();
    }
    cross(target: Element) {
      this.report([{ target, isIntersecting: true }]);
    }
  }
  const real = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  beforeEach(() => {
    FakeObserver.made = [];
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
  });
  afterEach(() => {
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = real;
  });
  /** The observer whose root is narrowed to the scroller's middle: the one that says which page is in front. */
  const middle = () => FakeObserver.made.find((o) => o.options.rootMargin === '-50% 0px -50% 0px');

  const pager = <T extends { id?: string }>(
    items: T[],
    position?: readonly [() => unknown, (id: unknown) => unknown],
    key?: (row: T) => unknown,
  ) => {
    let list = m$scrollTargetBehavior(
      VirtualList(items, ({ item }) => Text(String(item.id ?? ''))),
      'paging',
    );
    if (key) list = m$itemKey(list, key);
    return position ? m$scrollPosition(list, { id: position }) : list;
  };

  it('is a column of pages in the flow of whatever scrolls the screen, each as tall as that scroller’s room under the chrome, snapped to its start', () => {
    const list = pager(reels(['a']));
    expect(list.hasAttribute('data-paging')).toBe(true);
    // It is not a scroller of its own: nothing around it is made as tall as its room.
    expect(list.classList.contains('bl-tall')).toBe(false);
    expect(VStack(list).classList.contains('bl-tall')).toBe(false);

    const sheet = css();
    expect(sheet).toMatch(
      /\.bl-vlist\[data-paging\] \{\s*overflow: visible;[^}]*--bl-page-top: var\(--bl-chrome-top, var\(--bl-frame-top, 0px\)\);\s*--bl-page: calc\(var\(--bl-page-room, 100dvh\) - var\(--bl-page-top\) - var\(--bl-chrome-bottom, var\(--bl-frame-bottom, 0px\)\) - var\(--bl-bottom-bar-inset, 0px\)\);/,
    );
    // Under a toolbar that floats over the content the page starts at the frame's edge, under the toolbar.
    expect(sheet).toMatch(
      /\[data-top-toolbar-placement="overlay"\] \.bl-vlist\[data-paging\] \{\s*--bl-page-top: var\(--bl-frame-top, 0px\);/,
    );
    expect(sheet).toMatch(
      /\.bl-vlist\[data-paging\] > \.bl-vlist-body > \.bl-vlist-row \{[^}]*block-size: var\(--bl-page\);\s*scroll-snap-align: start;\s*scroll-snap-stop: always;\s*scroll-margin-block: var\(--bl-page-top\) 0;/,
    );
    expect(sheet).toMatch(/\[data-bl-paging\] \{\s*scroll-snap-type: y mandatory;\s*\}/);
    // A pane or a sheet's body measures its pages against its own box, and the page's bottom bar is not in it.
    expect(sheet).toMatch(
      /\[data-bl-paging\]:not\(html\) \{\s*container-type: size;\s*--bl-page-room: 100cqb;\s*--bl-bottom-bar-inset: 0px;/,
    );
    expect(sheet).not.toMatch(/100cqb;\s*scroll-snap-align/);
  });

  it('snaps the scroller it is in while it is in the page: the document, or the pane that scrolls it, and lets it go when it leaves', async () => {
    const root = document.documentElement;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount((() => pager(reels(['a', 'b']))) as never, host);
    await flush();
    expect(root.hasAttribute('data-bl-paging')).toBe(true);
    dispose();
    expect(root.hasAttribute('data-bl-paging')).toBe(false);

    const pane = document.createElement('div');
    pane.style.overflowY = 'auto';
    host.appendChild(pane);
    const again = mount((() => pager(reels(['a', 'b']))) as never, pane);
    await flush();
    expect(pane.hasAttribute('data-bl-paging')).toBe(true);
    expect(root.hasAttribute('data-bl-paging')).toBe(false);
    again();
    expect(pane.hasAttribute('data-bl-paging')).toBe(false);
    host.remove();
  });

  it('writes the page across the middle of its scroller to `.scrollPosition(id:)`, and scrolls to a page the app writes', async () => {
    const [current, setCurrent] = $signal<string | null>(null);
    const writes: (string | null)[] = [];
    const write = (id: unknown) => {
      writes.push(id as string | null);
      setCurrent(id as string | null);
    };
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() => pager(reels(['a', 'b', 'c']), [current, write], (row) => row.id)) as never,
      host,
    );
    await flush();
    await flush();
    const rows = [...host.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    expect(rows.map((r) => r.dataset.blId)).toEqual(['a', 'b', 'c']);
    for (const row of rows) row.scrollIntoView = jest.fn();
    // The browser watches every page against the window's middle: nothing is read as the page scrolls.
    const observer = middle();
    expect(observer?.options.root).toBeNull();
    expect([...(observer?.watched ?? [])]).toEqual(rows);
    // A fling: row b crosses the middle.
    observer?.cross(rows[1] as HTMLElement);
    await flush();
    expect(writes).toEqual(['b']);
    // The write back is the list's own: it does not scroll again, nor write `none`.
    expect(rows[1]?.scrollIntoView).not.toHaveBeenCalled();
    // A page the app writes is scrolled to, and not written back as `none`.
    setCurrent('c');
    await flush();
    expect(rows[2]?.scrollIntoView).toHaveBeenCalled();
    expect(writes).toEqual(['b']);
    // Arrived there, nothing new is written.
    observer?.cross(rows[2] as HTMLElement);
    expect(writes).toEqual(['b']);
    dispose();
    expect(observer?.watched.size).toBe(0);
    host.remove();
  });

  it('watches a page added later, and writes back the key `.itemKey` gave, as it gave it: a reel compared with its id is in front', async () => {
    // A number key stays a number, so `current == row.item.id` holds for the page in front (Mention's Clips: `current.map { $0 == row.item.id }`).
    const [items, setItems] = $signal([{ n: 10 }, { n: 20 }]);
    const [current, setCurrent] = $signal<unknown>(null);
    const writes: unknown[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$scrollPosition(
          m$itemKey(
            m$scrollTargetBehavior(
              VirtualList(items, ({ item }) => Text(String(item.n))),
              'paging',
            ),
            (row: { n: number }) => row.n,
          ),
          {
            id: [
              current,
              (id: unknown) => {
                writes.push(id);
                setCurrent(id);
              },
            ] as const,
          },
        )) as never,
      host,
    );
    await flush();
    await flush();
    setItems([{ n: 10 }, { n: 20 }, { n: 30 }]);
    await flush();
    const rows = [...host.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    expect(middle()?.watched.has(rows[2] as HTMLElement)).toBe(true);
    middle()?.cross(rows[2] as HTMLElement);
    await flush();
    expect(writes).toEqual([30]);
    dispose();
    host.remove();
  });
});
