/** @jest-environment jsdom */
// `.floatingContent(view)`: a view over a list's rows (an "N new posts" pill), held under the screen's top toolbar. It is no row: it takes no
// room, paints nothing and docks nothing, so only the view's own surface shows, and it rests under a row the list pins there.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { m$floatingContent, m$stickyIndices, mount, Text, VirtualList } from '../index';

const flush = () => Promise.resolve();
const flat = (css: string) => css.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(`${selector} {`);
  return at < 0 ? '' : sheet.slice(at, sheet.indexOf('}', at) + 1);
};

describe('VirtualList(…).floatingContent', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the view on a line of its own where the rows start: no row, no pin, no dock mark', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(
      () =>
        m$floatingContent(
          VirtualList(['a', 'b'], ({ item }) => Text(item)),
          Text('3 new posts'),
        ),
      host,
    );
    await flush();
    await flush();
    const list = host.querySelector('.bl-vlist') as HTMLElement;
    const floating = list.querySelector(':scope > .bl-vlist-floating') as HTMLElement;
    expect(floating.hidden).toBe(false);
    expect(floating.textContent).toBe('3 new posts');
    // Before the rows, after the header; the rows are the body's alone.
    expect([...list.children].map((c) => c.className)).toEqual([
      'bl-vlist-header',
      'bl-vlist-floating',
      'bl-vlist-body',
      'bl-vlist-empty',
      'bl-vlist-footer',
    ]);
    expect([...list.querySelectorAll('.bl-vlist-row')].map((r) => r.textContent)).toEqual([
      'a',
      'b',
    ]);
    // It is held by its class, not as a pinned row: the surface fill and the toolbar's dock are a pinned row's, never this view's.
    expect(floating.hasAttribute('data-sticky')).toBe(false);
    expect(list.querySelector('[data-sticky], [data-pinned], bl-dock-mark')).toBeNull();
    expect(floating.style.cssText).toBe('');
    dispose();
  });

  it('first frame: the line is 0 high, transparent and held at the toolbar’s foot, under the rows the list pins there', () => {
    const sheet = flat(readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8'));
    const own = rule(sheet, '.bl-vlist-floating');
    expect(own).toContain('position: sticky;');
    expect(own).toContain(
      'top: calc(var(--bl-chrome-top, var(--bl-frame-top, 0px)) + var(--bl-vlist-held, 0px));',
    );
    expect(own).toContain('height: 0;');
    expect(own).toContain('overflow: visible;');
    // Nothing paints it: no fill, no border, no shadow, no glass of its own; only the view it holds draws.
    expect(own).not.toMatch(/background|border|shadow|backdrop-filter/);
    expect(sheet).not.toMatch(/\.bl-vlist-floating[^{]*\{[^}]*background/);
  });

  it('first frame in a screen: the floating line computes 0 high with no fill, where a pinned row there paints the surface', async () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
    document.head.append(style);
    const host = document.createElement('div');
    host.className = 'bl-top-toolbar-viewport';
    document.body.append(host);
    const dispose = mount(
      () =>
        m$floatingContent(
          m$stickyIndices(
            VirtualList(['tabs', 'a'], ({ item }) => Text(item)),
            [0],
          ),
          Text('2 new posts'),
        ),
      host,
    );
    // The first frame: before the rows' microtask, the line is already there and already 0 high.
    const floating = host.querySelector('.bl-vlist-floating') as HTMLElement;
    const first = getComputedStyle(floating);
    expect(first.height).toBe('0px');
    expect(first.position).toBe('sticky');
    expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).toContain(first.backgroundColor);
    await flush();
    await flush();
    // A pinned row in a screen's content is the strip: Bloom paints it on the surface, which is why a pill there drew a bar.
    const strip = host.querySelector('[data-sticky="top"]') as HTMLElement;
    expect(getComputedStyle(strip).backgroundColor).not.toBe('');
    expect(['', 'transparent', 'rgba(0, 0, 0, 0)']).toContain(
      getComputedStyle(floating).backgroundColor,
    );
    expect(getComputedStyle(floating).height).toBe('0px');
    dispose();
    style.remove();
  });

  it('rests under a row the list pins: the pinned row’s height is `--bl-vlist-held`', async () => {
    const observed: Element[] = [];
    let report:
      | ((entries: { target: Element; contentRect: { height: number } }[]) => void)
      | undefined;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
      constructor(cb: typeof report) {
        report = cb;
      }
      observe(target: Element) {
        observed.push(target);
      }
      unobserve() {}
      disconnect() {}
    };
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(
      () =>
        m$floatingContent(
          m$stickyIndices(
            VirtualList(['tabs', 'a'], ({ item }) => Text(item)),
            [0],
          ),
          Text('2 new posts'),
        ),
      host,
    );
    await flush();
    await flush();
    const list = host.querySelector('.bl-vlist') as HTMLElement;
    expect(observed.map((t) => t.textContent)).toEqual(['tabs']);
    report?.([{ target: observed[0]!, contentRect: { height: 48 } }]);
    expect(list.style.getPropertyValue('--bl-vlist-held')).toBe('48px');
    dispose();
    delete (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
  });
});
