/** @jest-environment jsdom */
// `VirtualList` and `Submenu` on the DOM: the rows a list keeps and when it asks for more, and the menu level a
// submenu opens in place of the menu's rows.

import {
  $signal,
  Button,
  Item,
  m$emptyState,
  m$footerContent,
  m$headerContent,
  m$id,
  m$itemKey,
  m$onEndReached,
  m$onPress,
  m$scrollPosition,
  m$stickyIndices,
  Menu,
  mount,
  Section,
  Submenu,
  Text,
  VirtualList,
} from '../index';

const flush = () => Promise.resolve();

describe('VirtualList', () => {
  it('marks the rows its `.stickyIndices` name, by their place, as the list changes', async () => {
    const [items, setItems] = $signal(['tabs', 'a', 'b']);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$stickyIndices(
          VirtualList(items, ({ item }) => Text(item)),
          [0],
        )) as never,
      host,
    );
    await flush();
    await flush();
    const held = () =>
      [...host.querySelectorAll('.bl-vlist-row')].map((row) => row.hasAttribute('data-pinned'));
    // The strip is row 0 of the list, in the list's own body: the rows after it scroll under it.
    expect(held()).toEqual([true, false, false]);
    expect(host.querySelector('.bl-vlist-body > .bl-vlist-row[data-pinned]')?.textContent).toBe(
      'tabs',
    );
    // A row put before it takes the place, so the mark follows the place and not the row.
    setItems(['new', 'tabs', 'a', 'b']);
    await flush();
    expect(held()).toEqual([true, false, false, false]);
    dispose();
    host.remove();
  });

  it('draws a row for each item, keeping a row by its key as the list changes', async () => {
    const [items, setItems] = $signal([
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
    ]);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const built = jest.fn();
    const dispose = mount(
      (() =>
        m$itemKey(
          VirtualList(items, ({ item }) => {
            built(item.id);
            return m$id(Text(item.text), item.id);
          }),
          (item: { id: string }) => item.id,
        )) as never,
      host,
    );
    await flush();
    await flush();
    expect(host.querySelectorAll('.bl-text').length).toBe(2);
    expect(built).toHaveBeenCalledTimes(2);
    setItems([
      { id: 'b', text: 'B' },
      { id: 'a', text: 'A' },
      { id: 'c', text: 'C' },
    ]);
    await flush();
    expect([...host.querySelectorAll('.bl-text')].map((n) => n.textContent)).toEqual([
      'B',
      'A',
      'C',
    ]);
    expect(built).toHaveBeenCalledTimes(3);
    expect(host.querySelector('[data-bl-id="c"]')?.textContent).toBe('C');
    dispose();
    host.remove();
  });

  it('updates just the changed value under a stable key and keeps the slot', async () => {
    const [items, setItems] = $signal([
      { id: 'a', text: 'Unread' },
      { id: 'b', text: 'Original' },
    ]);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const built = jest.fn();
    const dispose = mount(
      (() =>
        m$itemKey(
          VirtualList(items, ({ item }) => {
            built(item.id);
            return Text(item.text);
          }),
          (item: { id: string }) => item.id,
        )) as never,
      host,
    );
    await flush();
    await flush();
    const first = host.querySelector('.bl-vlist-row');
    const second = host.querySelector('[data-bl-id="b"] .bl-text');
    setItems([
      { id: 'a', text: 'Read' },
      { id: 'b', text: 'Original' },
    ]);
    await flush();
    expect(host.querySelector('.bl-vlist-row')).toBe(first);
    expect(first?.textContent).toBe('Read');
    expect(host.querySelector('[data-bl-id="b"] .bl-text')).toBe(second);
    expect(built.mock.calls).toEqual([['a'], ['b'], ['a']]);
    dispose();
    host.remove();
  });

  it('does not strand repeated keys when the next list arrives', async () => {
    const [items, setItems] = $signal(['a', 'a', 'b']);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$itemKey(
          VirtualList(items, ({ item }) => Text(item)),
          (item: string) => item,
        )) as never,
      host,
    );
    await flush();
    await flush();
    const rows = () => [...host.querySelectorAll('.bl-vlist-row')].map((n) => n.textContent);
    expect(rows()).toEqual(['a', 'a', 'b']);
    for (const values of [['b', 'a', 'a', 'a'], ['b', 'a'], []]) {
      setItems(values);
      await flush();
      expect(rows()).toEqual(values);
    }
    dispose();
    host.remove();
  });

  it('draws its header and footer, and its empty state only while it has no rows', async () => {
    const [items, setItems] = $signal<string[]>([]);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$emptyState(
          m$footerContent(
            m$headerContent(
              VirtualList(items, ({ item }) => Text(item)),
              Text('head'),
            ),
            Text('foot'),
          ),
          Text('nothing'),
        )) as never,
      host,
    );
    await flush();
    const empty = host.querySelector('.bl-vlist-empty') as HTMLElement;
    const body = host.querySelector('.bl-vlist-body') as HTMLElement;
    expect(empty.hidden).toBe(false);
    expect(body.hidden).toBe(true);
    expect(host.querySelector('.bl-vlist-header')?.textContent).toBe('head');
    expect(host.querySelector('.bl-vlist-footer')?.textContent).toBe('foot');
    setItems(['one']);
    await flush();
    await flush();
    expect(empty.hidden).toBe(true);
    expect(body.hidden).toBe(false);
    dispose();
    host.remove();
  });

  it('asks for more once for each length when the scroll reaches the end', async () => {
    const [items, setItems] = $signal(['a', 'b']);
    const more = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$onEndReached(
          VirtualList(items, ({ item }) => Text(item)),
          more,
        )) as never,
      host,
    );
    await flush();
    // jsdom lays nothing out: every box is 0 high, so the list is at its end. It has no stylesheet either, so the list scrolls with the document (the scroller a list
    // is in is read when its end mark is put in the page).
    expect(more).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('scroll'));
    expect(more).toHaveBeenCalledTimes(1);
    setItems(['a', 'b', 'c']);
    await flush();
    document.dispatchEvent(new Event('scroll'));
    expect(more).toHaveBeenCalledTimes(2);
    dispose();
    host.remove();
  });

  it('asks for more when an observer says the end is near, and reads no size or scroll position to know it', async () => {
    // The end's observer (the list's window of rows has one of its own, with its own margin).
    const seen: IntersectionObserverCallback[] = [];
    const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        if (options?.rootMargin?.endsWith('px 0px')) seen.push(callback);
      }
      observe() {}
      disconnect() {}
    };
    try {
      const [items, setItems] = $signal(['a', 'b']);
      const more = jest.fn();
      const host = document.createElement('div');
      document.body.appendChild(host);
      const dispose = mount(
        (() =>
          m$onEndReached(
            VirtualList(items, ({ item }) => Text(item)),
            more,
          )) as never,
        host,
      );
      await flush();
      const list = host.querySelector('.bl-vlist') as HTMLElement;
      expect(list.querySelector('.bl-vlist-end')).not.toBeNull();
      const reads = jest.spyOn(list, 'scrollHeight', 'get');
      const say = (isIntersecting: boolean) =>
        seen[0]?.([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
      say(false);
      list.dispatchEvent(new Event('scroll'));
      expect(more).not.toHaveBeenCalled();
      say(true);
      say(true);
      expect(more).toHaveBeenCalledTimes(1);
      setItems(['a', 'b', 'c']);
      await flush();
      say(true);
      expect(more).toHaveBeenCalledTimes(2);
      expect(reads).not.toHaveBeenCalled();
      dispose();
      host.remove();
    } finally {
      (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
    }
  });

  it('scrolls to the row whose id is written, then writes none back', async () => {
    const [position, setPosition] = $signal<string | null>(null);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$scrollPosition(
          VirtualList(['a', 'b'], ({ item }) => m$id(Text(item), item)),
          {
            id: [position, setPosition],
          },
        )) as never,
      host,
    );
    await flush();
    const scrollIntoView = jest.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView as never;
    setPosition('b');
    await flush();
    // the browser finds the place, in the scroller that holds the row (the document's, or the list's own)
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(host.querySelector('[data-bl-id="b"]'));
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    expect(position()).toBe(null);
    dispose();
    host.remove();
  });
});

describe('Submenu', () => {
  it('replaces the menu rows with its own, a header returns to them, and a row of it runs and closes the menu', async () => {
    const copied = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        Menu(
          Button(Text('More')),
          Section(
            Item('Top'),
            Submenu('Share', m$onPress(Item('Copy link'), copied), Item('Email')),
          ),
        )) as never,
      host,
    );
    (host.querySelector('button') as HTMLElement).click();
    await flush();
    const panel = document.querySelector('.bl-menu') as HTMLElement;
    const list = panel.querySelector('.bl-menu-list:not(.bl-menu-level)') as HTMLElement;
    expect(list.hidden).toBe(false);
    (panel.querySelector('.bl-menu-sub') as HTMLElement).click();
    expect(list.hidden).toBe(true);
    const level = panel.querySelector('.bl-menu-level') as HTMLElement;
    expect([...level.querySelectorAll('.bl-menu-text')].map((n) => n.textContent)).toEqual([
      'Share',
      'Copy link',
      'Email',
    ]);
    // The header returns to the menu's rows.
    (level.querySelector('.bl-menu-back') as HTMLElement).click();
    expect(panel.querySelector('.bl-menu-level')).toBeNull();
    expect(list.hidden).toBe(false);
    expect(document.querySelector('.bl-menu')).not.toBeNull();
    // A row of the submenu runs and the menu closes.
    (panel.querySelector('.bl-menu-sub') as HTMLElement).click();
    const copy = [...panel.querySelectorAll('.bl-menu-level .bl-menu-item')].find(
      (r) => r.textContent === 'Copy link',
    )!;
    (copy as HTMLElement).click();
    expect(copied).toHaveBeenCalledTimes(1);
    await flush();
    // The panel leaves with its closing motion; the trigger says it is closed.
    expect(host.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    dispose();
    host.remove();
  });
});

describe('a VirtualList built inside a reactive child', () => {
  it('does not depend on its own start, so a screen drawn by a member function is built once', async () => {
    const { $r, m$headerContent, VStack } = await import('../index');
    let built = 0;
    const dispose = mount(
      () =>
        VStack(
          $r(() => {
            built += 1;
            return m$headerContent(
              VirtualList(['a', 'b'], ({ item }) => Text(String(item))),
              Text('Notice'),
            );
          }),
        ),
      document.body,
    );
    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(built).toBe(1);
      expect(document.querySelectorAll('.bl-vlist-row')).toHaveLength(2);
    } finally {
      dispose();
    }
  });
});
