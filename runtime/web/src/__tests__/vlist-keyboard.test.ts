/** @jest-environment jsdom */
// `.keyboardNavigation(.rows)`: a VirtualList's rows are one roving focus group. j/k move the focus row by row from anywhere in the
// page, ↓/↑ from a row; Enter opens the row; only the row holding the group's place is a tab stop; a row whose content the window
// gave back is drawn before it is focused and brought into view; typing, a key held and a modal leave the keys alone.

import { el } from '../core';
import { m$keyboardNavigation, m$onPress, mount, Text, VirtualList } from '../index';

type Report = { target: Element; isIntersecting: boolean; boundingClientRect: { height: number } };
let observers: {
  callback: (entries: Report[]) => void;
  targets: Set<Element>;
  options?: IntersectionObserverInit;
}[] = [];
class FakeIntersectionObserver {
  private readonly entry;
  constructor(callback: (entries: Report[]) => void, options?: IntersectionObserverInit) {
    this.entry = { callback, targets: new Set<Element>(), options };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.targets.add(target);
  }
  unobserve(target: Element) {
    this.entry.targets.delete(target);
  }
  disconnect() {
    this.entry.targets.clear();
  }
}
const far = (rows: Element[]) => {
  const window = observers.find((o) => o.options?.rootMargin === '200%');
  window?.callback(
    rows.map((target) => ({ target, isIntersecting: false, boundingClientRect: { height: 100 } })),
  );
};

const scrolled: Element[] = [];
beforeEach(() => {
  observers = [];
  scrolled.length = 0;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver =
    FakeIntersectionObserver;
  globalThis.requestAnimationFrame = (() => 0) as never;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  // jsdom lays nothing out: every element has a box, the rows one under another by their index.
  Element.prototype.getClientRects = function () {
    return [{}] as unknown as DOMRectList;
  };
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const row = this.closest('.bl-vlist-row');
    const index = row ? [...row.parentElement!.children].indexOf(row) : 0;
    return {
      top: index * 100,
      bottom: index * 100 + 100,
      left: 0,
      right: 0,
      width: 0,
      height: 100,
    } as DOMRect;
  };
  document.body.innerHTML = '<div id="root"></div>';
});

afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const press = (
  key: string,
  init: KeyboardEventInit = {},
  target: EventTarget = document.activeElement ?? document.body,
) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

/** A feed of posts, each a pressable row that records its opening. */
const feed = (opened: string[], items = ['a', 'b', 'c', 'd']) => {
  const root = document.getElementById('root')!;
  mount(
    () =>
      m$keyboardNavigation(
        VirtualList(items, ({ item }) => m$onPress(Text(`post ${item}`), () => opened.push(item))),
        'rows',
      ),
    root,
  );
  return root;
};
const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.bl-vlist-row')];

describe('.keyboardNavigation(.rows)', () => {
  it('moves the focus row by row with j and k, from the first readable row, and brings the row into view', async () => {
    const root = feed([]);
    await settle();
    const all = rows(root);
    press('j', {}, document.body);
    expect(document.activeElement).toBe(all[0]!.firstElementChild);
    expect(scrolled.at(-1)).toBe(all[0]);
    press('j');
    expect(document.activeElement).toBe(all[1]!.firstElementChild);
    press('j');
    press('k');
    expect(document.activeElement).toBe(all[1]!.firstElementChild);
    expect(scrolled.at(-1)).toBe(all[1]);
  });

  it('keeps one tab stop, the row holding the group’s place', async () => {
    const root = feed([]);
    await settle();
    const stops = () => rows(root).map((r) => (r.firstElementChild as HTMLElement).tabIndex);
    expect(stops()).toEqual([0, -1, -1, -1]);
    press('j', {}, document.body);
    press('j');
    expect(stops()).toEqual([-1, 0, -1, -1]);
  });

  it('moves with ↓ and ↑ only from a row: elsewhere they scroll the page', async () => {
    const root = feed([]);
    await settle();
    const down = press('ArrowDown', {}, document.body);
    expect(down.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(document.body);
    press('j', {}, document.body);
    press('ArrowDown');
    expect(document.activeElement).toBe(rows(root)[1]!.firstElementChild);
    press('ArrowUp');
    expect(document.activeElement).toBe(rows(root)[0]!.firstElementChild);
  });

  it('opens the focused row with Enter', async () => {
    const opened: string[] = [];
    feed(opened);
    await settle();
    press('j', {}, document.body);
    press('j');
    press('Enter');
    expect(opened).toEqual(['b']);
  });

  it('draws a row whose content the window gave back before it focuses it, and keeps it while it holds the focus', async () => {
    const root = feed([]);
    await settle();
    const all = rows(root);
    far([all[2]!]);
    expect(all[2]!.textContent).toBe('');
    press('j', {}, document.body);
    press('j');
    press('j');
    expect(all[2]!.textContent).toBe('post c');
    expect(document.activeElement).toBe(all[2]!.firstElementChild);
    far([all[2]!]);
    expect(all[2]!.textContent).toBe('post c');
  });

  it('leaves the keys alone while typing, with a key held, or behind a modal', async () => {
    const root = feed([]);
    await settle();
    const input = el('input');
    document.body.append(input);
    input.focus();
    expect(press('j').defaultPrevented).toBe(false);
    expect(press('j', { metaKey: true }, document.body).defaultPrevented).toBe(false);
    const modal = el('div');
    modal.setAttribute('aria-modal', 'true');
    document.body.append(modal);
    expect(press('j', {}, document.body).defaultPrevented).toBe(false);
    modal.remove();
    expect(press('j', {}, document.body).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(rows(root)[0]!.firstElementChild);
  });

  it('focuses the row itself when its view is not a control, and Enter presses its view', async () => {
    const root = document.getElementById('root')!;
    const clicks: string[] = [];
    mount(
      () =>
        m$keyboardNavigation(
          VirtualList(['a', 'b'], ({ item }) => {
            const t = Text(item);
            t.addEventListener('click', () => clicks.push(item));
            return t;
          }),
          'rows',
        ),
      root,
    );
    await settle();
    press('j', {}, document.body);
    expect(document.activeElement).toBe(rows(root)[0]);
    press('Enter');
    expect(clicks).toEqual(['a']);
  });
});
