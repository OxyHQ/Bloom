/** @jest-environment jsdom */
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import {
  PINNED_TOP,
  TOOLBAR_DOCK_DURATION,
  TOOLBAR_DOCK_LEAD,
  toolbarDockRules,
} from '../../../../../src/design-tokens/toolbar-dock';
import {
  $signal,
  m$background,
  m$presentation,
  m$sticky,
  m$stickyIndices,
  m$topToolbar,
  mount,
  Text,
  TopToolbar,
  VirtualList,
  VStack,
} from '../index';
import { DOM_STRUCTURE } from '../structure.generated';
import { STYLESHEET } from '../styles.generated';

// A top toolbar docks with the row pinned under it (`design-tokens/toolbar-dock.ts`): the toolbar is the row's surface while the row is held
// under it and floats (transparent, with its edge effect) before. jsdom measures no layout and draws no CSS, so these read the rules, the
// attribute the runtime sets and the observer it sets it from; none of it is seen in a browser.

const flush = () => Promise.resolve();
const flat = (css: string) => css.replace(/\s+/g, ' ');

type Entry = Pick<IntersectionObserverEntry, 'isIntersecting'>;
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly targets: Element[] = [];
  disconnected = false;
  constructor(
    readonly callback: (entries: Entry[]) => void,
    readonly options?: IntersectionObserverInit,
  ) {
    FakeObserver.all.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  disconnect() {
    this.disconnected = true;
  }
  /** What the browser says when the mark crosses the window's top. */
  say(isIntersecting: boolean) {
    this.callback([{ isIntersecting }]);
  }
}
const live = () => FakeObserver.all.filter((o) => !o.disconnected);

beforeEach(() => {
  FakeObserver.all = [];
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
});
afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  document.body.replaceChildren();
});

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('the dock rules in %s', (_name, sheet) => {
  const rules = toolbarDockRules();
  // The part: from the mark's rule to the end of the toolbar's transition (the structure table drops the markers a page's build reads).
  const from = sheet.indexOf('.bl-dock-mark{');
  const motionAt = sheet.indexOf(
    '@media(prefers-reduced-motion:no-preference){.bl-top-toolbar:not(',
    from,
  );
  const kept = sheet.slice(from, sheet.indexOf('}}', motionAt) + 2);

  it('is a part only a page that pins a row keeps', () => {
    if (_name === 'the stylesheet') expect(sheet).toContain('/*needs:bl-dock-mark*/.bl-dock-mark{');
    // The class the part needs is the one the runtime gives the mark.
    expect(
      require('node:fs').readFileSync(require('node:path').join(__dirname, '../dock.ts'), 'utf8'),
    ).toContain("'bl-dock-mark'");
    expect(kept.length).toBeGreaterThan(200);
    // What the part holds is what the tokens say, minified.
    expect(kept).toContain('top:calc(-1*(var(--bl-chrome-top,var(--bl-frame-top,0px)) + 12px))');
    expect(rules).toContain(`+ ${TOOLBAR_DOCK_LEAD}px`);
  });

  it('makes the toolbar the surface the pinned row paints, and takes the edge effect from it, once a row of its screen is docked', () => {
    // The screen's toolbar (its direct child) reads a docked row of its viewport; a bar that is opaque already and the app's own view are left alone.
    const screen =
      '.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-docked])>.bl-top-toolbar:not([data-presentation=bar],[data-presentation=navigation],[data-presentation=content])';
    expect(kept).toContain(`${screen}{background-color:var(--bloom-surface,var(--background))}`);
    expect(kept).toContain(`${screen}::before{opacity:0}`);
    // Not a per-screen opt-in: nothing in the rules names a screen, a tab or a page.
    expect(kept).not.toMatch(/data-screen|bl-tabs|\.bl-vlist/);
  });

  it('changes over a short time, and not at all under reduced motion', () => {
    expect(TOOLBAR_DOCK_DURATION).toBe(150);
    const motion =
      kept.match(/@media\(prefers-reduced-motion:no-preference\)\{(.*?)\}\}/)?.[1] ?? '';
    expect(motion).toContain('transition:background-color 150ms ease-out');
    expect(motion).toContain('::before{transition:opacity 150ms ease-out');
    // The transition is stated only there: a toolbar with reduced motion changes at once.
    expect(
      kept.replace(/@media\(prefers-reduced-motion:no-preference\)\{.*?\}\}/, ''),
    ).not.toContain('transition');
  });

  it('keeps the pinned row where the toolbar ends and the mark a lead above it', () => {
    expect(PINNED_TOP).toBe('var(--bl-chrome-top,var(--bl-frame-top,0px))');
    // The mark reaches from a lead above the place the row holds to just inside the row: its end is in the row, so it adds nothing to the page's scroll.
    expect(kept).toContain('inset-inline:0');
    expect(kept).toContain('height:calc(var(--bl-chrome-top,var(--bl-frame-top,0px)) + 13px)');
    expect(kept).toContain('position:absolute');
    expect(kept).toContain('pointer-events:none');
  });

  it('draws the toolbar from the window top to the foot of its row, so it meets the row with no seam', () => {
    // The fill is on the toolbar's own box, the box the edge effect lives in (`top-edge-row.test.ts`): from the window's top, over the status bar and the cutout.
    expect(sheet).toContain('.bl-top-toolbar{--bl-reading-transition:0px;');
    expect(flat(kept)).not.toContain('--bl-top-inset');
  });
});

describe('the toolbar and the pinned row use one surface and one place', () => {
  it('the row paints the surface fill the toolbar takes', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(() => m$background(Text('tabs'), 'surfaceFill'), host);
    const painted = (host.querySelector('.bl-text') as HTMLElement).getAttribute('style') ?? '';
    expect(flat(painted)).toContain('var(--bloom-surface, var(--background))');
    dispose();
  });

  it('a pinned row and the mark share the place the row holds', () => {
    const nodes = require('node:fs').readFileSync(
      require('node:path').join(__dirname, '../nodes.css'),
      'utf8',
    ) as string;
    expect(flat(nodes)).toContain(
      '.bl-vlist-body > .bl-vlist-row[data-sticky] { position: sticky; top: var(--bl-chrome-top, var(--bl-frame-top, 0px)); z-index: 1; content-visibility: visible; }',
    );
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(() => m$sticky(Text('bar')), host);
    expect((host.querySelector('.bl-text') as HTMLElement).style.top).toBe(
      'var(--bl-chrome-top, var(--bl-frame-top, 0px))',
    );
    dispose();
    expect(PINNED_TOP.replace(/,/g, ', ')).toBe('var(--bl-chrome-top, var(--bl-frame-top, 0px))');
  });
});

describe('a pinned row of a list', () => {
  const build = async (items: Value<string[]>, pinned: number[] | Value<number[]>) => {
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(
      (() =>
        m$stickyIndices(
          VirtualList(items as never, ({ item }) => Text(item as string)),
          pinned as never,
        )) as never,
      host,
    );
    await flush();
    await flush();
    return { host, dispose };
  };
  type Value<T> = T | (() => T);

  it('carries one mark and one observer, whose root is the top edge of the window as a line', async () => {
    const { host, dispose } = await build(['tabs', 'a', 'b'], [0]);
    const rows = [...host.querySelectorAll('.bl-vlist-row')];
    expect(rows.map((r) => r.querySelectorAll(':scope > .bl-dock-mark').length)).toEqual([1, 0, 0]);
    const mark = rows[0]!.querySelector(':scope > .bl-dock-mark')!;
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    expect(live()).toHaveLength(1);
    expect(live()[0]!.targets).toEqual([mark]);
    // The whole height off the bottom: the root is the line at the window's top, so the state is the observer's one boolean.
    expect(live()[0]!.options?.rootMargin).toBe('0px 0px -100% 0px');
    dispose();
  });

  it('is docked while the mark crosses the top, and not before', async () => {
    const { host, dispose } = await build(['tabs', 'a', 'b'], [0]);
    const row = host.querySelector('.bl-vlist-row') as HTMLElement;
    expect(row.hasAttribute('data-docked')).toBe(false);
    live()[0]!.say(true);
    expect(row.hasAttribute('data-docked')).toBe(true);
    live()[0]!.say(false);
    expect(row.hasAttribute('data-docked')).toBe(false);
    dispose();
  });

  it('stops watching, and leaves no mark or state, where the row stops being pinned or goes', async () => {
    const [items, setItems] = $signal(['tabs', 'a', 'b']);
    const [pinned, setPinned] = $signal([0]);
    const { host, dispose } = await build(items, pinned);
    const row = host.querySelector('.bl-vlist-row') as HTMLElement;
    live()[0]!.say(true);
    expect(row.hasAttribute('data-docked')).toBe(true);
    // A row put before it moves the place, and the mark goes with the place: the new first row is the pinned one (a new observer), the old one is not.
    setItems(['new', 'tabs', 'a', 'b']);
    await flush();
    const marks = [...host.querySelectorAll('.bl-vlist-row')].map(
      (r) => r.querySelectorAll('.bl-dock-mark').length,
    );
    expect(marks).toEqual([1, 0, 0, 0]);
    expect(host.querySelector('[data-docked]')).toBeNull();
    expect(live()).toHaveLength(1);
    setPinned([]);
    await flush();
    expect(host.querySelector('.bl-dock-mark')).toBeNull();
    expect(live()).toHaveLength(0);
    dispose();
  });

  it('keeps its observer while the row stays pinned at another index', async () => {
    const [pinned, setPinned] = $signal([0, 1]);
    const { host, dispose } = await build(['tabs', 'more', 'a'], pinned);
    expect(live()).toHaveLength(2);
    const [first] = live();
    setPinned([0]);
    await flush();
    expect(live()).toHaveLength(1);
    expect(live()[0]).toBe(first);
    expect(host.querySelectorAll('.bl-dock-mark')).toHaveLength(1);
    dispose();
  });

  it('is not docked, and nothing throws, where the browser has no observer', async () => {
    delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    const { host, dispose } = await build(['tabs', 'a'], [0]);
    expect(host.querySelector('.bl-dock-mark')).toBeNull();
    expect(host.querySelector('.bl-vlist-row[data-sticky]')).not.toBeNull();
    expect(host.querySelector('[data-docked]')).toBeNull();
    dispose();
  });
});

describe('a view held at the top', () => {
  it('carries the mark of the pinned row; one held at the bottom does not', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(
      () =>
        VStack(m$sticky(VStack(Text('search')), 'top'), m$sticky(VStack(Text('foot')), 'bottom')),
      host,
    );
    const [top, bottom] = [...host.querySelectorAll('.bl-v')].filter(
      (v) => (v as HTMLElement).style.position === 'sticky',
    ) as HTMLElement[];
    expect(top!.querySelectorAll(':scope > .bl-dock-mark')).toHaveLength(1);
    expect(bottom!.querySelector('.bl-dock-mark')).toBeNull();
    live()[0]!.say(true);
    expect(top!.hasAttribute('data-docked')).toBe(true);
    dispose();
    expect(live()).toHaveLength(0);
  });

  it('takes the mark away when its edge becomes the bottom, and brings it back', async () => {
    const [edge, setEdge] = $signal<string>('top');
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(() => m$sticky(VStack(Text('x')), edge), host);
    const view = host.querySelector('.bl-v') as HTMLElement;
    expect(view.querySelector('.bl-dock-mark')).not.toBeNull();
    live()[0]!.say(true);
    setEdge('bottom');
    await flush();
    expect(view.querySelector('.bl-dock-mark')).toBeNull();
    expect(view.hasAttribute('data-docked')).toBe(false);
    setEdge('top');
    await flush();
    expect(view.querySelector('.bl-dock-mark')).not.toBeNull();
    dispose();
  });
});

describe('the screen that holds a pinned row', () => {
  it('has its toolbar as the direct child the rules name, beside the viewport that holds the row', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(
      (() =>
        m$topToolbar(
          m$stickyIndices(
            VirtualList(['tabs', 'a'], ({ item }) => Text(item as string)),
            [0],
          ),
          TopToolbar('Profile'),
        )) as never,
      host,
    );
    await flush();
    await flush();
    live()[0]!.say(true);
    const screen = host.querySelector('.bl-top-toolbar-screen') as HTMLElement;
    // The rules' selector, as the DOM states it: the toolbar a direct child of the screen, the docked row inside the screen's viewport.
    expect(screen.querySelector(':scope > .bl-top-toolbar')).not.toBeNull();
    expect(screen.querySelector(':scope > .bl-top-toolbar-viewport [data-docked]')).not.toBeNull();
    expect(screen.querySelector(':scope > .bl-top-toolbar [data-docked]')).toBeNull();
    // Nothing is wired by the app: the toolbar carries no state of its own for it.
    expect(screen.querySelector('.bl-top-toolbar')?.hasAttribute('data-docked')).toBe(false);
    dispose();
  });

  it('a bar that is opaque already is left as it is (the rules do not name it)', () => {
    const bar = m$presentation(TopToolbar('Bar'), 'bar') as HTMLElement;
    expect(bar.dataset.presentation).toBe('bar');
    expect(toolbarDockRules()).toContain('[data-presentation="bar"]');
  });
});
