/** @jest-environment jsdom */

import {
  Text,
  TopToolbar,
  VirtualList,
  ZStack,
  m$glass,
  m$overlay,
  m$stickyIndices,
  m$topToolbar,
  mount,
} from '../index';
import { DOM_STRUCTURE } from '../structure.generated';
import { STYLESHEET } from '../styles.generated';
import { parseSheet, resolve, type Sheet } from './cascade';

// The screen's stuck chrome (its top toolbar and the strip a list pins under it) is drawn over every row that scrolls under it, whatever a row raises inside
// itself: an `.overlay()`'s layer (level 1), a glass's `backdrop-filter`, a transform, a video's own layer. jsdom paints nothing, so this reads the generated
// stylesheet through the cascade resolver (`cascade.ts`) over the structure the runtime builds for Mention's feed, and computes each node's level in the
// content's stacking context, as a browser orders paint: a node's level is that of its outermost ancestor under the content that forms a stacking context.
// None of it was seen in a browser.

afterEach(() => document.body.replaceChildren());

/** The value `prop` has on `el`: its inline style first, then the stylesheet. */
const value = (sheet: Sheet, el: HTMLElement, prop: string): string | undefined =>
  el.style.getPropertyValue(prop) || resolve(sheet, el, prop);

/** Whether `el` forms a stacking context (CSS 2.1 Appendix E and what later specs add). */
function stacks(sheet: Sheet, el: HTMLElement): boolean {
  const v = (p: string) => value(sheet, el, p);
  // A box that draws no box (a pinned row's block) stacks nothing.
  if (v('display') === 'contents') return false;
  const position = v('position') ?? 'static';
  const z = v('z-index') ?? 'auto';
  if (position === 'fixed' || position === 'sticky') return true;
  if (position !== 'static' && z !== 'auto') return true;
  if (v('isolation') === 'isolate') return true;
  if ((v('opacity') ?? '1') !== '1') return true;
  for (const p of [
    'transform',
    'filter',
    'backdrop-filter',
    '-webkit-backdrop-filter',
    'mask',
    'clip-path',
  ])
    if ((v(p) ?? 'none') !== 'none') return true;
  if (/\b(paint|layout|strict|content)\b/.test(v('contain') ?? '')) return true;
  if (v('content-visibility') === 'auto') return true;
  if ((v('will-change') ?? 'auto').split(',').some((w) => /transform|opacity|filter/.test(w)))
    return true;
  return false;
}

/** `el`'s level in `context`'s stacking context: the z-index of its outermost ancestor under `context` that stacks (0 for `auto`), else 0. */
function level(sheet: Sheet, el: HTMLElement, context: HTMLElement): number {
  let outer: HTMLElement | null = null;
  for (let at: HTMLElement | null = el; at && at !== context; at = at.parentElement) {
    if (stacks(sheet, at)) outer = at;
  }
  if (!outer) return 0;
  const z = value(sheet, outer, 'z-index') ?? 'auto';
  return z === 'auto' ? 0 : Number(z);
}

/** A row that raises what an app's row can: a node of its own at a level above the strip's, and a transform. */
function raised(): HTMLElement {
  const e = document.createElement('div');
  e.className = 'raised';
  e.style.setProperty('position', 'relative');
  e.style.setProperty('z-index', '5');
  e.style.setProperty('transform', 'translateZ(0)');
  e.textContent = 'raised';
  return e;
}

/** Mention's feed: a toolbar, the tabs pinned under it, then posts with an overlay (a duration badge), a glass and a raised node. */
function feed(): HTMLElement {
  const rows = ['tabs', 'overlay', 'glass', 'raised', 'post'];
  const list = m$stickyIndices(
    VirtualList(rows, ({ item }) => {
      if (item === 'overlay') return m$overlay(Text('a video'), Text('0:42'));
      if (item === 'glass') return m$glass(Text('a glass pill'));
      if (item === 'raised') return raised();
      return Text(item as string);
    }),
    [0],
  );
  const root = document.createElement('div');
  document.body.append(root);
  mount((() => m$topToolbar(ZStack(list), TopToolbar('Feed'))) as never, root);
  return root;
}

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('stuck chrome in %s', (_name, source) => {
  const sheet = parseSheet(source, { supports: () => true, media: () => false });

  it('draws the pinned strip over everything a row raises', async () => {
    const root = feed();
    await Promise.resolve();
    await Promise.resolve();
    const viewport = root.querySelector('.bl-top-toolbar-viewport') as HTMLElement;
    expect(viewport).toBeTruthy();
    // The content is its own stacking context: nothing in it reaches the toolbar's level.
    expect(stacks(sheet, viewport)).toBe(true);
    const strip = viewport.querySelector(
      '.bl-vlist-row[data-pinned] > [data-sticky="top"]',
    ) as HTMLElement;
    expect(strip).toBeTruthy();
    const pinned = level(sheet, strip, viewport);
    expect(pinned).toBeGreaterThan(0);
    const rows = [...viewport.querySelectorAll<HTMLElement>('.bl-vlist-row:not([data-pinned])')];
    expect(rows.length).toBe(4);
    const inside = rows.flatMap((row) => [row, ...row.querySelectorAll<HTMLElement>('*')]);
    // The overlay's layer (z-index 1), the glass and the raised node are there, and each is below the strip.
    expect(inside.some((e) => e.classList.contains('bl-overlay'))).toBe(true);
    expect(inside.some((e) => e.classList.contains('bl-glass'))).toBe(true);
    expect(inside.some((e) => e.classList.contains('raised'))).toBe(true);
    for (const e of inside)
      expect([e.className, level(sheet, e, viewport)]).toEqual([e.className, 0]);
  });

  it('draws the top toolbar over the content', async () => {
    const root = feed();
    await Promise.resolve();
    const screen = root.querySelector('.bl-top-toolbar-screen') as HTMLElement;
    const toolbar = screen.querySelector(':scope > .bl-top-toolbar') as HTMLElement;
    const viewport = screen.querySelector(':scope > .bl-top-toolbar-viewport') as HTMLElement;
    expect(stacks(sheet, screen)).toBe(true);
    expect(level(sheet, toolbar, screen)).toBeGreaterThan(level(sheet, viewport, screen));
    // Everything in the content is at the content's level in the screen.
    for (const e of viewport.querySelectorAll<HTMLElement>('*'))
      expect(level(sheet, e, screen)).toBeLessThan(level(sheet, toolbar, screen));
  });
});
