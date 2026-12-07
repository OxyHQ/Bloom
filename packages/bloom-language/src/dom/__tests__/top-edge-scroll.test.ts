/** @jest-environment jsdom */
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { TOOLBAR_DOCK_LEAD } from '../../../../../src/design-tokens/toolbar-dock';
import { bottomEdgeForegroundMask } from '../../../../../src/design-tokens/progressive-edge';
import {
  EDGE_SCROLL_LINKED,
  TOP_EDGE_SCROLL,
  TOP_EDGE_TIMELINE,
  topEdgeScrollRules,
} from '../../../../../src/design-tokens/top-edge-scroll';
import {
  ScrollView,
  Text,
  TopToolbar,
  VStack,
  VirtualList,
  ZStack,
  m$bottomToolbar,
  m$presentation,
  m$scrollEdge,
  m$stickyIndices,
  m$topToolbar,
  m$topToolbarPlacement,
  mount,
} from '../index';
import { DOM_STRUCTURE } from '../structure.generated';
import { STYLESHEET } from '../styles.generated';
import {
  animatedNumber,
  evaluate,
  matching,
  members,
  parseSheet,
  resolve,
  unparsed,
  type Env,
  type Sheet,
} from './cascade';

// A top toolbar's `auto` edge arrives with the scroll (`design-tokens/top-edge-scroll.ts`), and the content under an overlay bottom toolbar is masked by its edge. jsdom draws no CSS and runs
// no animation, so these read the generated stylesheet through a small cascade resolver (`cascade.ts`: specificity, order, `@supports` and `@media`), over the structures the real runtime builds
// for Mention's profile, its panels and its signed-out banner, and say what each node has at rest and at 10 and 20 px of scroll. None of it was seen in a browser.

const flush = () => Promise.resolve();
/** The runtime has put its marks in (a microtask after the page is built). */
const settled = async () => {
  await flush();
  await flush();
};

/** A browser with scroll and view timelines (everything the stylesheet's `@supports` ask for), a pointer that is fine or coarse. */
const browser = (pointer: 'fine' | 'coarse' = 'fine', timelines = true): Env => ({
  supports: () => timelines,
  media: (query) => query.replace(/\s+/g, '').includes(`pointer:${pointer}`),
});
const sheetFor = (source: string, env: Env = browser()) => parseSheet(source, env);

type Host = 'document' | 'deck' | 'compact';

/** The page around a screen, as the shell draws it: the document (a main panel in `.bl-navigation-screens`), a Deck panel, the compact pane (the two bounded ones: a root that fills the height). */
function around(host: Host, build: () => Node): { screen: HTMLElement; dispose: () => void } {
  const root = document.createElement('div');
  root.id = 'root';
  const parent = document.createElement('div');
  if (host === 'document') {
    parent.className = 'bl-navigation-screens';
    root.append(parent);
  } else {
    const fill = document.createElement('div');
    fill.className = 'bl-fill-h';
    parent.className = host === 'deck' ? 'bl-deck-panel' : 'bl-chat-shell';
    const stack = document.createElement('div');
    stack.className = 'bl-navigation-screens';
    parent.append(stack);
    fill.append(parent);
    root.append(fill);
  }
  document.body.append(root);
  const into =
    host === 'document' ? parent : (parent.querySelector('.bl-navigation-screens') as HTMLElement);
  const dispose = mount(build as never, into);
  return { screen: into.querySelector('.bl-top-toolbar-screen') as HTMLElement, dispose };
}

beforeEach(() => {
  // a browser with scroll timelines: the dock's marks name their timeline
  (globalThis as { CSS?: unknown }).CSS = { supports: () => true };
});
afterEach(() => {
  delete (globalThis as { CSS?: unknown }).CSS;
  document.body.replaceChildren();
});

/** Mention's profile (`ProfileScreen.bloom`): a toolbar over an overlay screen, `.scrollEdge(.auto)`, and a list whose first row is pinned below the banner. */
const profile =
  (edge: string | null = 'auto', placement = 'overlay') =>
  () => {
    const list = m$stickyIndices(
      VirtualList(['tabs', 'post', 'post'], ({ item }) => Text(item as string)),
      [0],
    );
    const screen = m$topToolbarPlacement(
      m$topToolbar(ZStack(list), TopToolbar('Profile')),
      placement,
    );
    return (edge === null ? screen : m$scrollEdge(screen, edge)) as never;
  };

const toolbarOf = (screen: HTMLElement) =>
  screen.querySelector(':scope > .bl-top-toolbar') as HTMLElement;
const viewportOf = (screen: HTMLElement) =>
  screen.querySelector(':scope > .bl-top-toolbar-viewport') as HTMLElement;

/** The timelines the screen can see by name: its scrollers that name one (the outermost, per `top-edge-scroll.ts`), by what the stylesheet resolves for each. */
const namedBy = (sheet: Sheet, screen: HTMLElement, name: string) =>
  [...screen.querySelectorAll('*')].filter((e) =>
    (resolve(sheet, e, 'scroll-timeline') ?? '').startsWith(`${name} `),
  );

/** The edge's blur radius on the screen's toolbar at a scroll (`px`), as the cascade and the animation leave it. */
function radius(
  sheet: Sheet,
  screen: HTMLElement,
  scroll: { scroller: number; page: number },
): number {
  const bar = toolbarOf(screen);
  const raw = resolve(sheet, bar, '--bl-progressive-edge-radius', 'before') ?? '';
  const visible = (timeline: string) => namedBy(sheet, screen, timeline).length === 1;
  const p = animatedNumber(sheet, bar, '--bl-edge-progress', scroll, visible);
  return evaluate(raw.replace(/var\(--bl-edge-progress,\s*1\)/, String(p)));
}

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('the scroll-linked edge in %s', (_name, source) => {
  const sheet = sheetFor(source);

  it('is one animation of one number on the toolbar and on the viewport beside it, on the scroll offset 0 to 20px', () => {
    expect(TOP_EDGE_SCROLL).toBe(20);
    expect(source).toContain(
      '@property --bl-edge-progress{syntax:"<number>";inherits:false;initial-value:1}',
    );
    const frames = sheet.keyframes.get('bl-edge-in');
    expect([...frames!.keys()]).toEqual(['from', 'to']);
    expect(frames!.get('from')!.get('--bl-edge-progress')).toBe('0');
    expect(frames!.get('to')!.get('--bl-edge-progress')).toBe('1');
    const { screen, dispose } = around('deck', profile());
    for (const target of [toolbarOf(screen), viewportOf(screen)]) {
      expect(resolve(sheet, target, 'animation')).toBe('bl-edge-in linear both');
      expect(resolve(sheet, target, 'animation-range')).toBe('0px 20px');
      expect(resolve(sheet, target, 'animation-timeline')).toBe(TOP_EDGE_TIMELINE);
    }
    dispose();
  });

  it('asks the browser for scroll timelines, their scope and a length range, and is not there without them', () => {
    expect(source).toContain(`@supports ${EDGE_SCROLL_LINKED}{`);
    const without = sheetFor(source, browser('fine', false));
    const { screen, dispose } = around('deck', profile());
    expect(resolve(without, toolbarOf(screen), 'animation')).toBeUndefined();
    // no animation: the number is its initial value, the blur is whole, as it was before this rule
    expect(radius(without, screen, { scroller: 0, page: 0 })).toBe(12);
    dispose();
  });
});

describe.each<[Host]>([['document'], ['deck'], ['compact']])(
  'the profile header at rest, in %s',
  (host) => {
    const sheet = sheetFor(STYLESHEET);

    it('has no blur at rest, all of it from 20px of scroll on, in between linked to the scroll', () => {
      const { screen, dispose } = around(host, profile());
      expect(matching(sheet, toolbarOf(screen)).length).toBeGreaterThan(0);
      expect(radius(sheet, screen, { scroller: 0, page: 0 })).toBe(0);
      expect(radius(sheet, screen, { scroller: 10, page: 10 })).toBe(6);
      expect(radius(sheet, screen, { scroller: 20, page: 20 })).toBe(12);
      expect(radius(sheet, screen, { scroller: 400, page: 400 })).toBe(12);
      // the host says whose scroll it is: the page's where the document scrolls, the screen's scroller everywhere else (a Deck panel and the compact pane)
      expect(radius(sheet, screen, { scroller: 20, page: 0 })).toBe(host === 'document' ? 0 : 12);
      expect(radius(sheet, screen, { scroller: 0, page: 20 })).toBe(host === 'document' ? 12 : 0);
      dispose();
    });

    it('is linked to the page in the document and to the outermost scroller of the screen elsewhere, one rule set', async () => {
      const { screen, dispose } = around(host, profile());
      await settled();
      const bar = toolbarOf(screen);
      const viewport = viewportOf(screen);
      const timeline = host === 'document' ? 'scroll(root block)' : TOP_EDGE_TIMELINE;
      expect(resolve(sheet, bar, 'animation-timeline')).toBe(timeline);
      expect(resolve(sheet, viewport, 'animation-timeline')).toBe(timeline);
      // the screen is the scope of the names it has, and its one scroller (the profile's list) names the timeline
      expect(resolve(sheet, screen, 'timeline-scope')).toBe('--bl-dock,--bl-edge');
      const named = namedBy(sheet, screen, TOP_EDGE_TIMELINE);
      expect(named).toHaveLength(1);
      expect(named[0]!.classList.contains('bl-vlist')).toBe(true);
      dispose();
    });

    it("has a dock fill of 0 at rest: the toolbar is the row's surface only while the row is held, and the edge is what the dock has not taken", async () => {
      const { screen, dispose } = around(host, profile());
      await flush();
      await flush();
      const bar = toolbarOf(screen);
      expect(screen.hasAttribute('data-dock')).toBe(true);
      expect(resolve(sheet, bar, 'opacity', 'after')).toBe('0');
      // the fill and the edge layer are animated by the dock's timeline over the pinned mark's exit, the fill to 1 and the edge to 0, so at rest (before the range) they are what the base says
      expect(resolve(sheet, bar, 'animation-timeline', 'after')).toBe('--bl-dock');
      expect(resolve(sheet, bar, 'animation-range', 'after')).toBe(`cover calc(100% - ${TOOLBAR_DOCK_LEAD}px) cover 100%`);
      expect(resolve(sheet, bar, 'animation', 'after')).toBe('bl-dock-in linear both');
      expect(resolve(sheet, bar, 'animation', 'before')).toBe('bl-dock-out linear both');
      expect(sheet.keyframes.get('bl-dock-in')!.get('to')!.get('opacity')).toBe('1');
      expect(sheet.keyframes.get('bl-dock-out')!.get('to')!.get('opacity')).toBe('0');
      dispose();
    });

    it("keeps the fill, the veil and the blur away from a toolbar over a hero: the layer is the toolbar's own box, behind the buttons, without a fill of its own", () => {
      const { screen, dispose } = around(host, profile());
      const bar = toolbarOf(screen);
      // the edge layer paints a blur and a mask, no colour: at radius 0 there is nothing of it
      expect(resolve(sheet, bar, 'background-color', 'before')).toBeUndefined();
      expect(resolve(sheet, bar, 'backdrop-filter', 'before')).toBe(
        'blur(var(--bl-progressive-edge-radius))',
      );
      dispose();
    });
  },
);

describe('the edges that do not arrive with the scroll are left as they are', () => {
  const sheet = sheetFor(STYLESHEET);

  it.each(['always', 'none', 'soft', 'softToolbar'])(
    '`%s` has no animation and keeps its own blur',
    (edge) => {
      const { screen, dispose } = around('deck', profile(edge));
      expect(resolve(sheet, toolbarOf(screen), 'animation')).toBeUndefined();
      expect(resolve(sheet, viewportOf(screen), 'animation')).toBeUndefined();
      expect(resolve(sheet, toolbarOf(screen), '--bl-progressive-edge-radius')).toBe('12px');
      dispose();
    },
  );

  it('a toolbar with no `.scrollEdge` is `auto`: it arrives with the scroll too', () => {
    const { screen, dispose } = around('deck', profile(null));
    expect(resolve(sheet, toolbarOf(screen), 'animation-timeline')).toBe(TOP_EDGE_TIMELINE);
    expect(radius(sheet, screen, { scroller: 0, page: 0 })).toBe(0);
    dispose();
  });

  it('an opaque bar is no edge', () => {
    const { screen, dispose } = around('deck', () => {
      const bar = m$presentation(TopToolbar('Bar'), 'bar');
      return m$scrollEdge(m$topToolbar(ScrollView(Text('x')), bar), 'auto') as never;
    });
    expect(resolve(sheet, toolbarOf(screen), 'animation')).toBeUndefined();
    dispose();
  });

  it('a screen with two scrollers beside each other names a timeline two elements took, which resolves to none: its edge is whole', () => {
    const { screen, dispose } = around(
      'deck',
      () =>
        m$scrollEdge(
          m$topToolbar(VStack(ScrollView(Text('a')), ScrollView(Text('b'))), TopToolbar('Split')),
          'auto',
        ) as never,
    );
    expect(namedBy(sheet, screen, TOP_EDGE_TIMELINE)).toHaveLength(2);
    expect(radius(sheet, screen, { scroller: 0, page: 0 })).toBe(12);
    dispose();
  });

  it('a list a row holds is not a second scroller: only the outermost names the timeline', () => {
    const { screen, dispose } = around(
      'deck',
      () =>
        m$scrollEdge(
          m$topToolbar(
            ScrollView(VirtualList(['a'], () => ScrollView(Text('inner')))),
            TopToolbar('Nested'),
          ),
          'auto',
        ) as never,
    );
    const named = namedBy(sheet, screen, TOP_EDGE_TIMELINE);
    expect(named).toHaveLength(1);
    expect(named[0]!.classList.contains('bl-scroll')).toBe(true);
    expect(named[0]!.parentElement?.classList.contains('bl-top-toolbar-viewport')).toBe(true);
    dispose();
  });
});

describe("the content's soft fade, on a touch screen, arrives with the scroll too", () => {
  /** The first stop of the viewport's top mask: the mask's alpha at the window's edge. */
  const firstStop = (sheet: Sheet, screen: HTMLElement) => {
    const viewport = viewportOf(screen);
    const mask = resolve(sheet, viewport, '--bl-foreground-top-mask') ?? '';
    return { mask, edge: /rgba\(0, 0, 0, ([^)]*(?:\)[^)]*)*?)\) 0px/.exec(mask)?.[1] };
  };

  it('is whole at rest: an overlay screen with `.scrollEdge(.auto)` fades the banner under its toolbar only once the page has scrolled', () => {
    const sheet = sheetFor(STYLESHEET, browser('coarse'));
    const { screen, dispose } = around('deck', profile());
    const { mask, edge } = firstStop(sheet, screen);
    expect(edge).toBe('calc(1 - var(--bl-edge-progress, 1))');
    // progress 0: 1 - 0 is opaque; progress 1: 1 - 1 is clear, the stop the unlinked soft edge has
    const at = (p: number) =>
      evaluate((edge ?? '').replace('var(--bl-edge-progress, 1)', String(p)));
    expect(at(0)).toBe(1);
    expect(at(1)).toBe(0);
    // every stop is the same line: the unscaled soft edge at progress 1, whole at progress 0, and the last stop is opaque as it was
    expect(mask.match(/rgba\(0, 0, 0, /g)).toHaveLength(17);
    const scaled = [
      ...mask.matchAll(/rgba\(0, 0, 0, calc\(1 - ([\d.]+) \* var\(--bl-edge-progress, 1\)\)\)/g),
    ];
    expect(scaled).toHaveLength(15);
    expect(Number(scaled[0]![1])).toBeCloseTo(0.9888, 4);
    expect(mask).toContain('rgba(0, 0, 0, 1) calc(env(safe-area-inset-top, 0px) + 40px)');
    dispose();
  });

  it("is the screen's, run by the viewport's own animation of the number", () => {
    const sheet = sheetFor(STYLESHEET, browser('coarse'));
    const { screen, dispose } = around('deck', profile());
    expect(resolve(sheet, viewportOf(screen), 'animation-timeline')).toBe(TOP_EDGE_TIMELINE);
    dispose();
  });

  it('a soft edge asked for by name is not linked: it is the soft edge as it was', () => {
    const sheet = sheetFor(STYLESHEET, browser('coarse'));
    const { screen, dispose } = around('deck', profile('soft'));
    const { edge } = firstStop(sheet, screen);
    expect(edge).toBe('0');
    dispose();
  });

  it('a desktop window has no soft fade at all, at rest or scrolled', () => {
    const sheet = sheetFor(STYLESHEET, browser('fine'));
    const { screen, dispose } = around('deck', profile());
    expect(
      resolve(sheet, viewportOf(screen), '--bl-foreground-top-mask')?.replace(/\s+/g, ''),
    ).toBe('linear-gradient(#000,#000)');
    dispose();
  });
});

describe("the content under a bar gets the mask the bar's edge says, in every host", () => {
  const sheet = sheetFor(STYLESHEET);

  /** The signed-out banner as `AppShell` draws it: the panel's bottom toolbar over the stack of screens, with the options the shell passes (and the old ones, for contrast). */
  const withBanner =
    (options: Record<string, string>, edge: string | null = 'auto') =>
    () =>
      m$bottomToolbar(VStack(profile(edge)()), Text('Banner'), options) as never;
  const banner = { placement: 'overlay', foot: 'bleed', scope: 'panel' };

  const bottomOf = (root: HTMLElement) => root.closest('.bl-bottom-toolbar-screen') as HTMLElement;
  const around2 = (host: Host, options: Record<string, string>) => {
    const { screen, dispose } = around(host, withBanner(options));
    const bottom = bottomOf(screen);
    return {
      screen,
      bottom,
      bar: bottom.querySelector(':scope > .bl-screen-bottom-toolbar') as HTMLElement,
      viewport: bottom.querySelector(':scope > .bl-bottom-toolbar-viewport') as HTMLElement,
      dispose,
    };
  };

  it.each<[Host]>([['document'], ['deck'], ['compact']])(
    'the banner is an overlay bottom toolbar with the default edge in %s: its layer blurs and masks what runs under it',
    (host) => {
      const { bottom, bar, dispose } = around2(host, banner);
      expect(bottom.dataset.bottomToolbarScrollEdge).toBe('auto');
      expect(bottom.dataset.bottomToolbarPlacement).toBe('overlay');
      // the layer: a blur masked by the progressive edge, behind the banner, over the room above it (the one rule every overlay bottom toolbar has)
      expect(matching(sheet, bar, 'before').length).toBeGreaterThan(0);
      expect(resolve(sheet, bar, 'content', 'before')).toBe('""');
      expect(resolve(sheet, bar, 'backdrop-filter', 'before')).toBe(
        'blur(var(--bl-progressive-edge-radius))',
      );
      expect(resolve(sheet, bar, 'mask-image', 'before')).toBe('var(--bl-progressive-edge-mask)');
      expect(resolve(sheet, bar, '--bl-progressive-edge-radius')).toBe('12px');
      expect(resolve(sheet, bar, 'z-index', 'before')).toBe('-1');
      dispose();
    },
  );

  it.each<[Host]>([['deck'], ['compact']])(
    "bounded (%s) the panel's viewport is masked at the foot: clear under the banner's measured height, whole 72px above",
    (host) => {
      const { viewport, dispose } = around2(host, banner);
      const mask = resolve(sheet, viewport, '--bl-foreground-bottom-mask') ?? '';
      expect(mask).toBe(bottomEdgeForegroundMask());
      expect(resolve(sheet, viewport, 'mask-image')).toContain('var(--bl-foreground-bottom-mask');
      dispose();
    },
  );

  it("in the document the content is not masked: the bar's own layer is the edge", () => {
    const { viewport, dispose } = around2('document', banner);
    expect(resolve(sheet, viewport, 'mask-image')).toBe('none');
    dispose();
  });

  it('the old footer (`scrollEdge: "none"`) had neither the layer nor the mask: the posts showed through the banner', () => {
    for (const host of ['document', 'deck', 'compact'] as const) {
      const { bar, viewport, dispose } = around2(host, { ...banner, scrollEdge: 'none' });
      expect(resolve(sheet, bar, 'content', 'before')).toBeUndefined();
      expect(resolve(sheet, viewport, '--bl-foreground-bottom-mask')).toBe(
        'linear-gradient(#000,#000)',
      );
      dispose();
    }
  });

  it("the top does the same for every toolbar whose edge says so: the viewport is masked below the toolbar's box, in the bounded hosts, and the toolbar has its layer", () => {
    for (const host of ['deck', 'compact'] as const) {
      const { screen, dispose } = around(
        host,
        () => m$topToolbar(ScrollView(Text('x')), TopToolbar('Settings')) as never,
      );
      const mask = resolve(sheet, viewportOf(screen), '--bl-foreground-top-mask') ?? '';
      expect(mask).toContain('var(--bl-reading-top, 0px)');
      expect(resolve(sheet, toolbarOf(screen), 'content', 'before')).toBe('""');
      dispose();
      const none = around(
        host,
        () =>
          m$scrollEdge(m$topToolbar(ScrollView(Text('x')), TopToolbar('Chat')), 'none') as never,
      );
      expect(resolve(sheet, viewportOf(none.screen), '--bl-foreground-top-mask')).toBe(
        'linear-gradient(#000,#000)',
      );
      expect(resolve(sheet, toolbarOf(none.screen), 'content', 'before')).toBeUndefined();
      none.dispose();
    }
  });
});

describe("the stylesheet's rules were all readable by the resolver where a test depends on them", () => {
  it('has no rule of the scroll-linked edge that the DOM could not parse', () => {
    const own = parseSheet(topEdgeScrollRules(), { supports: () => true }).rules.flatMap((r) =>
      members(r.selector),
    );
    expect(own.length).toBeGreaterThan(0);
    expect(own.filter((selector) => unparsed.has(selector.replace(/"/g, '')))).toEqual([]);
  });
});
