/** @jest-environment jsdom */
// `.floatingContent(view)`: a view over a list's rows (an "N new posts" pill), held under the screen's top toolbar. It is no row: it takes no
// room, paints nothing and docks nothing, so only the view's own surface shows, and it hangs from the foot of a row the list pins (a profile's
// tab strip), never over it, placed there by the browser (anchor positioning), nothing measured by a script.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { m$floatingContent, m$stickyIndices, mount, Text, VirtualList } from '../index';
import { STYLESHEET } from '../styles.generated';
import { parseSheet, resolve } from './cascade';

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
    expect(own).toContain('top: var(--bl-chrome-top, var(--bl-frame-top, 0px));');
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

  // A profile: its summary above, its tab strip pinned (row 0), a pill over the rows. Built as an app builds it, the rows drawn.
  const profile = async (pins: number[] | null) => {
    const host = document.createElement('div');
    host.className = 'bl-top-toolbar-viewport';
    document.body.append(host);
    const dispose = mount(
      () =>
        m$floatingContent(
          m$stickyIndices(
            VirtualList(['tabs', 'a', 'section', 'b'], ({ item }) => Text(item)),
            pins,
          ),
          Text('3 new posts'),
        ),
      host,
    );
    await flush();
    await flush();
    const list = host.querySelector('.bl-vlist') as HTMLElement;
    const row = (text: string) =>
      [...list.querySelectorAll('.bl-vlist-row')]
        .find((r) => r.textContent === text)
        ?.querySelector(':scope > .bl-text') as HTMLElement;
    return {
      list,
      floating: list.querySelector(':scope > .bl-vlist-floating') as HTMLElement,
      row,
      dispose,
    };
  };
  const anchored = parseSheet(STYLESHEET, { supports: () => true, media: () => false });

  it('hangs from the foot of the row the list pins, never over it: the strip is the list’s anchor and the line sits at its bottom edge', async () => {
    const { list, floating, row, dispose } = await profile([0]);
    const strip = row('tabs');
    expect(strip.getAttribute('data-sticky')).toBe('top');
    // The list says it pins a row: a fact the runtime has, not a measure.
    expect(list.hasAttribute('data-pins')).toBe(true);
    // The strip names itself the anchor, scoped to its own list (another list's strip is never this pill's).
    expect(resolve(anchored, strip, 'anchor-name')).toBe('--bl-vlist-pin');
    expect(resolve(anchored, list, 'anchor-scope')).toBe('--bl-vlist-pin');
    // The line is placed at the strip's bottom edge, as wide as it: under it where it sits in the flow, under it once it is stuck.
    expect(resolve(anchored, floating, 'position')).toBe('absolute');
    expect(resolve(anchored, floating, 'position-anchor')).toBe('--bl-vlist-pin');
    expect(resolve(anchored, floating, 'top')).toBe('anchor(bottom)');
    expect(resolve(anchored, floating, 'left')).toBe('anchor(left)');
    expect(resolve(anchored, floating, 'right')).toBe('anchor(right)');
    // Still 0 high and unpainted: only the pill draws.
    expect(resolve(anchored, floating, 'height')).toBe('0');
    expect(resolve(anchored, floating, 'background')).toBeUndefined();
    // Nothing measured: no observer's number on the list or the line.
    expect(list.style.cssText).toBe('');
    expect(floating.style.cssText).toBe('');
    dispose();
  });

  it('the first row the list pins is the anchor, not a later one (a section head further down)', async () => {
    const { row, dispose } = await profile([0, 2]);
    expect(row('section').getAttribute('data-sticky')).toBe('top');
    expect(resolve(anchored, row('tabs'), 'anchor-name')).toBe('--bl-vlist-pin');
    expect(resolve(anchored, row('section'), 'anchor-name')).toBe('none');
    dispose();
  });

  it('a list that pins nothing, or a browser without anchor positioning, holds the line at the chrome’s foot', async () => {
    const plain = await profile(null);
    expect(plain.list.hasAttribute('data-pins')).toBe(false);
    expect(resolve(anchored, plain.floating, 'position')).toBe('sticky');
    expect(resolve(anchored, plain.floating, 'top')).toBe(
      'var(--bl-chrome-top, var(--bl-frame-top, 0px))',
    );
    plain.dispose();
    const older = parseSheet(STYLESHEET, { supports: () => false, media: () => false });
    const pinned = await profile([0]);
    expect(resolve(older, pinned.floating, 'position')).toBe('sticky');
    expect(resolve(older, pinned.floating, 'top')).toBe(
      'var(--bl-chrome-top, var(--bl-frame-top, 0px))',
    );
    pinned.dispose();
  });
});
