/** @jest-environment jsdom */
// A view that fills the height (`.frame(height: .full)`, `.frame(maxHeight: .full)`) and a paging list (`.scrollTargetBehavior(.paging)`), on the DOM:
// the stacks around them fill their column too, a screen whose content fills the height is its host's height and its list scrolls by itself, and a
// paging list is a row a page with its position both ways. jsdom lays nothing out: the classes the runtime sets and the rules `nodes.css` gives them
// are what is asserted here; where a row is placed is faked through `getBoundingClientRect`.

import {
  $signal,
  HStack,
  m$frame,
  m$itemKey,
  m$scrollPosition,
  m$scrollTargetBehavior,
  m$topToolbar,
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

  it('fills its box, a row a page snapped to its start, measured against the list', () => {
    const list = m$scrollTargetBehavior(
      VirtualList(reels(['a']), ({ item }) => Text(item.id)),
      'paging',
    );
    expect(list.hasAttribute('data-paging')).toBe(true);
    expect(list.classList.contains('bl-tall')).toBe(true);
    // The screen's content around it is tall, so the screen is its host's height (the window, a pane).
    const content = VStack(list);
    expect(content.classList.contains('bl-tall')).toBe(true);
    const screen = m$topToolbar(content, true);
    expect(screen.classList.contains('bl-top-toolbar-screen')).toBe(true);

    const sheet = css();
    expect(sheet).toMatch(
      /\.bl-vlist\[data-paging\] \{\s*container-type: size;[^}]*scroll-snap-type: y mandatory;/,
    );
    expect(sheet).toMatch(
      /\.bl-vlist\[data-paging\] > \.bl-vlist-body > \.bl-vlist-row \{[^}]*block-size: 100cqb;\s*scroll-snap-align: start;\s*scroll-snap-stop: always;\s*scroll-margin-block: 0;/,
    );
    expect(sheet).toMatch(
      /\.bl-vlist\[data-paging\] > \.bl-vlist-body > \.bl-vlist-row > :is\(\.bl-fill-h, \.bl-tall\) \{\s*flex: 1 1 auto;\s*min-height: 0;/,
    );
  });

  it('writes the page it settles on to `.scrollPosition(id:)`, and scrolls to a page the app writes', async () => {
    const [current, setCurrent] = $signal<string | null>(null);
    const writes: (string | null)[] = [];
    const write = (id: string | null) => {
      writes.push(id);
      setCurrent(id);
    };
    const host = document.createElement('div');
    document.body.appendChild(host);
    let list!: HTMLElement;
    const dispose = mount(
      (() => {
        list = m$scrollPosition(
          m$itemKey(
            m$scrollTargetBehavior(
              VirtualList(reels(['a', 'b', 'c']), ({ item }) => Text(item.id)),
              'paging',
            ),
            (row: { id: string }) => row.id,
          ),
          { id: [current, write] as const },
        );
        return list;
      }) as never,
      host,
    );
    await flush();
    await flush();
    const rows = [...host.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    expect(rows.map((r) => r.dataset.blId)).toEqual(['a', 'b', 'c']);
    // The list scrolled one page (each 800 tall): row b is at the list's top.
    let scrolled = 800;
    list.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () => ({ top: i * 800 - scrolled }) as DOMRect;
      row.scrollIntoView = jest.fn();
    });
    list.dispatchEvent(new Event('scrollend'));
    await flush();
    expect(writes).toEqual(['b']);
    // The write back is the list's own: it does not scroll again, nor write `none`.
    expect(rows[1]?.scrollIntoView).not.toHaveBeenCalled();
    // A page the app writes is scrolled to, and not written back as `none`.
    setCurrent('c');
    await flush();
    expect(rows[2]?.scrollIntoView).toHaveBeenCalled();
    expect(writes).toEqual(['b']);
    // Settled there, nothing new is written.
    scrolled = 1600;
    list.dispatchEvent(new Event('scrollend'));
    expect(writes).toEqual(['b']);
    dispose();
    host.remove();
  });

  it('writes back the key `.itemKey` gave, as it gave it: a reel compared with its id is in front', async () => {
    // A number key stays a number, so `current == row.item.id` holds for the page in front (Mention's Clips: `current.map { $0 == row.item.id }`).
    const [current, setCurrent] = $signal<unknown>(null);
    const writes: unknown[] = [];
    const host = document.createElement('div');
    document.body.appendChild(host);
    let list!: HTMLElement;
    const dispose = mount(
      (() => {
        list = m$scrollPosition(
          m$itemKey(
            m$scrollTargetBehavior(
              VirtualList([{ n: 10 }, { n: 20 }], ({ item }) => Text(String(item.n))),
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
        );
        return list;
      }) as never,
      host,
    );
    await flush();
    await flush();
    const rows = [...host.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    list.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
    rows.forEach((row, i) => {
      row.getBoundingClientRect = () => ({ top: i * 800 - 800 }) as DOMRect;
      row.scrollIntoView = jest.fn();
    });
    list.dispatchEvent(new Event('scrollend'));
    await flush();
    expect(writes).toEqual([20]);
    expect(rows[1]?.scrollIntoView).not.toHaveBeenCalled();
    dispose();
    host.remove();
  });
});
