/** @jest-environment jsdom */
// `.floatingContent(view)`: a view over a list's rows (an "N new posts" pill), held under the screen's top toolbar. It is no row: it takes no
// room, paints nothing and docks nothing, so only the view's own surface shows, and it hangs from the foot of a row the list pins (a profile's
// tab strip), never over it, placed there by the browser (anchor positioning), nothing measured by a script.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  $signal,
  $switch,
  m$floatingContent,
  m$floatingContentAnchor,
  m$stickyIndices,
  mount,
  Text,
  VirtualList,
} from '../index';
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
    // The rail a row's `.floatingContentAnchor()` uses goes before the line; the stylesheet shows it only where a row says so.
    expect([...list.children].map((c) => c.className)).toEqual([
      'bl-vlist-header',
      'bl-vlist-rail',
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
      'top: var(--bl-chrome-stack, var(--bl-chrome-top, var(--bl-frame-top, 0px)));',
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
    expect(resolve(anchored, list, 'anchor-scope')).toContain('--bl-vlist-pin');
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

  it('a list that pins nothing, or a browser without anchor positioning, holds the line at the top chrome stack’s foot', async () => {
    const plain = await profile(null);
    expect(plain.list.hasAttribute('data-pins')).toBe(false);
    expect(resolve(anchored, plain.floating, 'position')).toBe('sticky');
    expect(resolve(anchored, plain.floating, 'top')).toBe(
      'var(--bl-chrome-stack, var(--bl-chrome-top, var(--bl-frame-top, 0px)))',
    );
    plain.dispose();
    const older = parseSheet(STYLESHEET, { supports: () => false, media: () => false });
    const pinned = await profile([0]);
    expect(resolve(older, pinned.floating, 'position')).toBe('sticky');
    expect(resolve(older, pinned.floating, 'top')).toBe(
      'var(--bl-chrome-stack, var(--bl-chrome-top, var(--bl-frame-top, 0px)))',
    );
    pinned.dispose();
  });
});

// Home: the stories above, the feed tabs pinned (row 0), the "What's new?" composer under them (row 1, `.floatingContentAnchor()`), then the posts.
describe('VirtualList(…).floatingContent under a row that is top chrome (`.floatingContentAnchor()`)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });
  const anchored = parseSheet(STYLESHEET, { supports: () => true, media: () => false });
  const home = async (pins: number[] | null, composer = true) => {
    const host = document.createElement('div');
    host.className = 'bl-top-toolbar-viewport';
    document.body.append(host);
    const dispose = mount(
      () =>
        m$floatingContent(
          m$stickyIndices(
            VirtualList(['tabs', 'composer', 'a', 'b'], ({ item }) =>
              item === 'composer' && composer ? m$floatingContentAnchor(Text(item)) : Text(item),
            ),
            pins,
          ),
          Text('3 new posts'),
        ),
      host,
    );
    await flush();
    await flush();
    const list = host.querySelector('.bl-vlist') as HTMLElement;
    const slot = (text: string) =>
      [...list.querySelectorAll('.bl-vlist-row')].find(
        (r) => r.textContent === text,
      ) as HTMLElement;
    return {
      list,
      rail: list.querySelector(':scope > .bl-vlist-rail') as HTMLElement,
      line: list.querySelector(':scope > .bl-vlist-rail > .bl-vlist-line') as HTMLElement,
      floating: list.querySelector(':scope > .bl-vlist-floating') as HTMLElement,
      slot,
      dispose,
    };
  };

  it('the view says so with one attribute, and its row is the list’s chrome anchor', async () => {
    const { slot, dispose } = await home([0]);
    expect(slot('composer').querySelector('[data-floating-anchor]')).not.toBeNull();
    // The runtime marks the row and the list once the view is in its row: facts it has, no `:has()` over the rows (`marks.ts`).
    expect(slot('composer').hasAttribute('data-chrome')).toBe(true);
    expect(slot('a').hasAttribute('data-chrome')).toBe(false);
    expect(slot('composer').closest('.bl-vlist')?.hasAttribute('data-chrome')).toBe(true);
    expect(resolve(anchored, slot('composer'), 'anchor-name')).toBe('--bl-vlist-anchor');
    // The other rows are not.
    expect(resolve(anchored, slot('a'), 'anchor-name')).toBeUndefined();
    dispose();
  });

  it('while the composer is on screen the pill is under it: the rail starts the stack’s held height above the composer’s foot, its line sticky at the toolbar’s foot', async () => {
    const { list, rail, line, floating, dispose } = await home([0]);
    // The list holds the rail, so it scrolls with the rows wherever they scroll.
    expect(resolve(anchored, list, 'position')).toBe('relative');
    expect(resolve(anchored, list, 'anchor-scope')).toBe(
      '--bl-vlist-pin,--bl-vlist-anchor,--bl-vlist-body,--bl-vlist-line',
    );
    expect(resolve(anchored, rail, 'display')).toBe('block');
    expect(resolve(anchored, rail, 'position')).toBe('absolute');
    expect(resolve(anchored, rail, 'position-anchor')).toBe('--bl-vlist-anchor');
    // The height is the top chrome stack's (`--bl-stack-pinned`, the live member's: none while the strip is folded), never a list's own measure.
    expect(resolve(anchored, rail, 'top')).toBe(
      'calc(anchor(bottom) - var(--bl-stack-pinned, 0px))',
    );
    expect(resolve(anchored, rail, 'bottom')).toBe('anchor(--bl-vlist-body bottom)');
    expect(resolve(anchored, rail, 'pointer-events')).toBe('none');
    expect(resolve(anchored, line, 'position')).toBe('sticky');
    expect(resolve(anchored, line, 'top')).toBe('var(--bl-chrome-top, var(--bl-frame-top, 0px))');
    expect(resolve(anchored, line, 'height')).toBe('0');
    expect(resolve(anchored, line, 'anchor-name')).toBe('--bl-vlist-line');
    // The pill's line hangs the pinned row's height under the sticky line: at the composer's foot while it is below the stuck tabs.
    expect(resolve(anchored, floating, 'position')).toBe('absolute');
    expect(resolve(anchored, floating, 'position-anchor')).toBe('--bl-vlist-line');
    expect(resolve(anchored, floating, 'top')).toBe(
      'calc(anchor(top) + var(--bl-stack-pinned, 0px))',
    );
    expect(resolve(anchored, floating, 'left')).toBe('anchor(left)');
    expect(resolve(anchored, floating, 'right')).toBe('anchor(right)');
    // Nothing measured on the list: the only number is the stack's, on the screen.
    for (const node of [list, rail, line, floating]) expect(node.style.cssText).toBe('');
    dispose();
  });

  it('once the composer has scrolled away the pill is under the stuck tabs: the same sticky line, held at the chrome’s foot, plus the tabs’ height', () => {
    // max(composer's foot, chrome's foot + tabs' height): the line's place on screen is max(composer's foot − tabs' height, chrome's foot), the pill the tabs' height under it.
    const place = (composerFoot: number, chromeFoot: number, tabs: number) =>
      Math.max(composerFoot - tabs, chromeFoot) + tabs;
    // At the top: the composer under the tabs (the toolbar's foot at 56, the tabs 38, the composer's foot at 56 + 120 + 38 + 80).
    expect(place(294, 56, 38)).toBe(294);
    // Scrolled until the tabs stick and the composer's foot is still below them.
    expect(place(130, 56, 38)).toBe(130);
    // The composer gone up under the tabs, and long gone.
    expect(place(80, 56, 38)).toBe(94);
    expect(place(-900, 56, 38)).toBe(94);
  });

  it('with no pinned row the pill is under the composer, then at the chrome’s foot', async () => {
    const { floating, rail, dispose } = await home(null);
    expect(resolve(anchored, floating, 'position-anchor')).toBe('--bl-vlist-line');
    // The stack holds no member: its held height falls back to 0.
    expect(resolve(anchored, rail, 'top')).toContain('var(--bl-stack-pinned, 0px)');
    dispose();
  });

  it('a list with no such row, or a browser without anchor positioning, keeps the pinned row’s rule (or the stack’s sticky line) and shows no rail', async () => {
    const plain = await home([0], false);
    expect(plain.list.hasAttribute('data-chrome')).toBe(false);
    expect(resolve(anchored, plain.rail, 'display')).toBe('none');
    expect(resolve(anchored, plain.list, 'position')).toBeUndefined();
    expect(resolve(anchored, plain.floating, 'position-anchor')).toBe('--bl-vlist-pin');
    expect(resolve(anchored, plain.floating, 'top')).toBe('anchor(bottom)');
    plain.dispose();
    const older = parseSheet(STYLESHEET, {
      supports: (condition) => !condition.includes('anchor'),
      media: () => false,
    });
    const home2 = await home([0]);
    expect(resolve(older, home2.rail, 'display')).toBe('none');
    expect(resolve(older, home2.floating, 'position')).toBe('sticky');
    home2.dispose();
  });

  it('the list stops saying so once the view is gone', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const [shown, setShown] = $signal(true);
    const dispose = mount(
      () =>
        m$floatingContent(
          VirtualList(['composer', 'a'], ({ item }) =>
            item === 'composer'
              ? $switch(
                  () => (shown() ? 0 : 1),
                  [() => m$floatingContentAnchor(Text(item)), () => Text('signed out')],
                )
              : Text(item),
          ),
          Text('3 new posts'),
        ),
      host,
    );
    // A branch's arm is put in its row a microtask after it is built: the mark follows it.
    for (let i = 0; i < 4; i++) await flush();
    const list = host.querySelector('.bl-vlist') as HTMLElement;
    expect(list.hasAttribute('data-chrome')).toBe(true);
    setShown(false);
    await flush();
    await flush();
    expect(list.hasAttribute('data-chrome')).toBe(false);
    expect(list.querySelector('.bl-vlist-row[data-chrome]')).toBeNull();
    dispose();
  });
});
