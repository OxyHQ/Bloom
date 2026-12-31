/** @jest-environment jsdom */

import { STACK_RAMP } from '../../design-tokens/chrome-stack';
import {
  EDGE_SCROLL_LINKED,
  TOP_EDGE_SCROLL,
  topEdgeScrollRules,
} from '../../design-tokens/top-edge-scroll';
import {
  $signal,
  m$background,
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
// for Mention's profile, its panels and its signed-out banner, and say what each node has at rest and at 36 and 72 px of scroll. None of it was seen in a browser.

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

/** The page around a screen, as the shell draws it: the document (a main panel in `.bl-navigation-screens`, the window scrolls), a Deck's part and the compact pane (the two
 * bounded hosts: their pane scrolls the screens). */
function around(host: Host, build: () => Node): { screen: HTMLElement; dispose: () => void } {
  const root = document.createElement('div');
  root.id = 'root';
  const stack = document.createElement('div');
  stack.className = 'bl-navigation-screens';
  if (host === 'document') {
    root.append(stack);
  } else {
    const fill = document.createElement('div');
    fill.className = 'bl-fill-h';
    let pane: HTMLElement;
    if (host === 'deck') {
      pane = document.createElement('div');
      pane.className = 'bl-deck-part';
      fill.append(pane);
    } else {
      const shell = document.createElement('div');
      shell.className = 'bl-chat-shell';
      shell.dataset.blId = 'app-shell-bounded';
      pane = document.createElement('div');
      pane.className = 'bl-chat-pane';
      shell.append(pane);
      fill.append(shell);
    }
    pane.append(stack);
    root.append(fill);
  }
  document.body.append(root);
  const dispose = mount(build as never, stack);
  return { screen: stack.querySelector('.bl-top-toolbar-screen') as HTMLElement, dispose };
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

/** The share of the surface in the screen's toolbar edge at a scroll (0 to 1), as the cascade and the animation leave it. */
function radius(
  sheet: Sheet,
  screen: HTMLElement,
  scroll: { scroller: number; page: number },
): number {
  const bar = toolbarOf(screen);
  const raw = resolve(sheet, bar, '--bl-edge-fade-alpha', 'before') ?? '1';
  const p = animatedNumber(sheet, bar, '--bl-edge-progress', scroll, () => false);
  return evaluate(raw.replace(/var\(--bl-edge-progress,\s*0\)/, String(p)));
}

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('the scroll-linked edge in %s', (_name, source) => {
  const sheet = sheetFor(source);

  it('is one animation of one number on the toolbar, on the scroll of whatever scrolls its screen, offset 0 to 72px', () => {
    expect(TOP_EDGE_SCROLL).toBe(72);
    expect(source).toContain(
      '@property --bl-edge-progress{syntax:"<number>";inherits:false;initial-value:0}',
    );
    const frames = sheet.keyframes.get('bl-edge-in');
    expect([...frames!.keys()]).toEqual(['from', 'to']);
    expect(frames!.get('from')!.get('--bl-edge-progress')).toBe('0');
    expect(frames!.get('to')!.get('--bl-edge-progress')).toBe('0.65');
    const { screen, dispose } = around('deck', profile());
    const bar = toolbarOf(screen);
    expect(resolve(sheet, bar, 'animation')).toBe('bl-edge-in linear both');
    expect(resolve(sheet, bar, 'animation-range')).toBe('0px 72px');
    expect(resolve(sheet, bar, 'animation-timeline')).toBe('scroll(nearest block)');
    // the content is not masked: nothing runs on the viewport
    expect(resolve(sheet, viewportOf(screen), 'animation')).toBeUndefined();
    dispose();
  });

  it('asks the browser for scroll timelines and a length range, and is not there without them', () => {
    expect(source).toContain(`@supports ${EDGE_SCROLL_LINKED}{`);
    const without = sheetFor(source, browser('fine', false));
    const { screen, dispose } = around('deck', profile());
    expect(resolve(without, toolbarOf(screen), 'animation')).toBeUndefined();
    // An inactive scroll timeline (a page that already fits) always means rest.
    expect(radius(without, screen, { scroller: 0, page: 0 })).toBe(0);
    dispose();
  });
});

it('tracks the nearest pane without a CSS timeline, including reversal and cleanup', async () => {
  (globalThis as { CSS?: unknown }).CSS = { supports: () => false };
  const { screen, dispose } = around('deck', profile());
  const bar = toolbarOf(screen);
  const pane = screen.parentElement!;
  pane.style.overflowY = 'auto';
  const read = () => bar.style.getPropertyValue('--bl-edge-progress');
  const move = (offset: number) => {
    pane.scrollTop = offset;
    pane.dispatchEvent(new Event('scroll'));
  };
  await settled();
  expect(read()).toBe('0');
  move(36);
  expect(read()).toBe('0.325');
  move(100);
  expect(read()).toBe('0.65');
  move(-2);
  expect(read()).toBe('0');
  dispose();
  move(36);
  expect(read()).toBe('0');
});

describe.each<[Host]>([['document'], ['deck'], ['compact']])(
  'the profile header at rest, in %s',
  (host) => {
    const sheet = sheetFor(STYLESHEET);

    it('changes only coverage and leaves the full gradient in place on reversal', () => {
      const { screen, dispose } = around(host, profile());
      expect(resolve(sheet, toolbarOf(screen), '--bl-edge-length')).toBeUndefined();
      for (const offset of [0, 1, 10, 20, 23, 36, 54, 71, 72, 470, 48, 12, 0]) {
        expect(radius(sheet, screen, { scroller: offset, page: offset })).toBeCloseTo(
          0.65 * Math.min(1, offset / 72),
          5,
        );
      }
      dispose();
    });

    it('tracks the scrolling canvas without borrowing a child background or changing the panel', async () => {
      const [paint, setPaint] = $signal('#000000');
      const { screen, dispose } = around(host, () => {
        const view = m$background(ScrollView(m$background(Text('x'), '#ff0000')), paint);
        return m$topToolbar(m$topToolbarPlacement(view, 'overlay'), TopToolbar('Title')) as never;
      });
      const canvas = () => screen.style.getPropertyValue('--bl-edge-canvas');
      expect(canvas()).toBe('rgb(0, 0, 0)');
      setPaint('#fdfdfd');
      await settled();
      expect(canvas()).toBe('rgb(253, 253, 253)');
      setPaint('transparent');
      await settled();
      expect(canvas()).toBe('');
      expect(screen.style.getPropertyValue('--bloom-surface')).toBe('');
      dispose();
    });

    it('has no edge at rest, all of it from 72px of scroll on, in between linked to the scroll', () => {
      const { screen, dispose } = around(host, profile());
      expect(matching(sheet, toolbarOf(screen)).length).toBeGreaterThan(0);
      expect(radius(sheet, screen, { scroller: 0, page: 0 })).toBe(0);
      expect(radius(sheet, screen, { scroller: 36, page: 36 })).toBe(0.325);
      expect(radius(sheet, screen, { scroller: 72, page: 72 })).toBe(0.65);
      expect(radius(sheet, screen, { scroller: 400, page: 400 })).toBe(0.65);
      // the host says whose scroll it is: the page's where the document scrolls, the screen's scroller everywhere else (a Deck panel and the compact pane)
      expect(radius(sheet, screen, { scroller: 72, page: 0 })).toBe(host === 'document' ? 0 : 0.65);
      expect(radius(sheet, screen, { scroller: 0, page: 72 })).toBe(host === 'document' ? 0.65 : 0);
      dispose();
    });

    it('is linked to the scroll of whatever scrolls the screen: the window in the document, the pane in a bounded host, one rule set', async () => {
      const restore = laidOut();
      const { screen, dispose } = around(host, profile());
      await settled();
      expect(resolve(sheet, toolbarOf(screen), 'animation-timeline')).toBe('scroll(nearest block)');
      // the screen is the scope of the dock's name only; nothing in it names a scroll timeline
      expect(resolve(sheet, screen, 'timeline-scope')).toBe('--bl-dock');
      expect(
        [...screen.querySelectorAll('*')].filter((e) => resolve(sheet, e, 'scroll-timeline')),
      ).toEqual([]);
      dispose();
      restore();
    });

    it("has a stack fill of 0 at rest: the toolbar is the row's surface only while content lies beneath them, and the edge is what the stack has not filled", async () => {
      const restore = laidOut();
      const { screen, dispose } = around(host, profile());
      await flush();
      await flush();
      const bar = toolbarOf(screen);
      expect(screen.hasAttribute('data-dock')).toBe(true);
      expect(resolve(sheet, bar, 'opacity', 'after')).toBe('0');
      // The dock fades only the layer over the gradient, so controls stay covered.
      expect(resolve(sheet, bar, 'animation-timeline', 'after')).toBe('--bl-dock');
      expect(resolve(sheet, bar, 'animation-range', 'after')).toBe(
        `cover calc(100% - ${STACK_RAMP}px) cover 100%`,
      );
      expect(resolve(sheet, bar, 'animation', 'after')).toBe('bl-stack-in linear both');
      expect(resolve(sheet, bar, 'animation', 'before')).toBeUndefined();
      expect(sheet.keyframes.get('bl-stack-in')!.get('to')!.get('opacity')).toBe('1');
      expect(sheet.keyframes.has('bl-stack-out')).toBe(false);
      dispose();
      restore();
    });

    it("keeps the fill, the veil and the blur away from a toolbar over a hero: the layer is the toolbar's own box, behind the buttons, without a fill of its own", () => {
      const { screen, dispose } = around(host, profile());
      const bar = toolbarOf(screen);
      // the edge layer paints the surface's gradient, no fill of its own and no blur: at a share of 0 there is nothing of it
      expect(resolve(sheet, bar, 'background-color', 'before')).toBeUndefined();
      expect(resolve(sheet, bar, 'background-image', 'before')).toBe('var(--bl-edge-fade)');
      expect(resolve(sheet, bar, 'backdrop-filter', 'before')).toBeUndefined();
      dispose();
    });
  },
);

/** jsdom lays nothing out: every element has a box 40 high, as the profile's pinned strip has in a browser, so the top chrome stack has a live member. */
function laidOut(): () => void {
  const rects = jest
    .spyOn(Element.prototype, 'getClientRects')
    .mockReturnValue([{}] as unknown as DOMRectList);
  const boxes = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    top: 0,
    bottom: 40,
    height: 40,
    left: 0,
    right: 0,
    width: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  return () => {
    rects.mockRestore();
    boxes.mockRestore();
  };
}

describe('the edges that do not arrive with the scroll are left as they are', () => {
  const sheet = sheetFor(STYLESHEET);

  it.each(['always', 'none', 'soft', 'softToolbar'])(
    '`%s` has no animation and uses its stationary edge',
    (edge) => {
      const { screen, dispose } = around('deck', profile(edge));
      expect(resolve(sheet, toolbarOf(screen), 'animation')).toBeUndefined();
      expect(resolve(sheet, toolbarOf(screen), '--bl-edge-fade-alpha')).toBe(
        edge === 'always' ? '0.65' : undefined,
      );
      dispose();
    },
  );

  it('a toolbar with no `.scrollEdge` is `auto`: it arrives with the scroll too', () => {
    const { screen, dispose } = around('deck', profile(null));
    expect(resolve(sheet, toolbarOf(screen), 'animation-timeline')).toBe('scroll(nearest block)');
    expect(radius(sheet, screen, { scroller: 0, page: 0 })).toBe(0);
    dispose();
  });

  it('a navigation bar starts with a gradient and follows its scroll', () => {
    const { screen, dispose } = around('deck', () => {
      const bar = m$presentation(TopToolbar('Bar'), 'bar');
      return m$scrollEdge(m$topToolbar(ScrollView(Text('x')), bar), 'auto') as never;
    });
    expect(resolve(sheet, toolbarOf(screen), 'animation-timeline')).toBe('scroll(nearest block)');
    expect(resolve(sheet, toolbarOf(screen), 'background-color')).toBeUndefined();
    expect(radius(sheet, screen, { scroller: 0, page: 0 })).toBeCloseTo(0.65);
    expect(radius(sheet, screen, { scroller: 36, page: 36 })).toBeCloseTo(0.65);
    expect(radius(sheet, screen, { scroller: 72, page: 72 })).toBeCloseTo(0.65);
    dispose();
  });
});

describe("what runs under a bar is faded by the bar's own layer, in every host", () => {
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
    'the banner is an overlay bottom toolbar with the default edge in %s: its layer fades the surface over what runs under it',
    (host) => {
      const { bottom, bar, dispose } = around2(host, banner);
      expect(bottom.dataset.bottomToolbarScrollEdge).toBe('auto');
      expect(bottom.dataset.bottomToolbarPlacement).toBe('overlay');
      // the layer: the surface's gradient, behind the banner, over the room above it (the one rule every overlay bottom toolbar has)
      expect(matching(sheet, bar, 'before').length).toBeGreaterThan(0);
      expect(resolve(sheet, bar, 'content', 'before')).toBe('""');
      expect(resolve(sheet, bar, 'background-image', 'before')).toBe('var(--bl-edge-fade)');
      expect(resolve(sheet, bar, 'backdrop-filter', 'before')).toBeUndefined();
      expect(resolve(sheet, bar, 'z-index', 'before')).toBe('-1');
      dispose();
    },
  );

  it.each<[Host]>([['document'], ['deck'], ['compact']])(
    'the content is not masked in %s: the bars draw the edge',
    (host) => {
      const { viewport, dispose } = around2(host, banner);
      expect(resolve(sheet, viewport, 'mask-image')).toBeUndefined();
      dispose();
    },
  );

  it('a bar whose edge is `none` has no layer', () => {
    for (const host of ['document', 'deck', 'compact'] as const) {
      const { bar, dispose } = around2(host, { ...banner, scrollEdge: 'none' });
      expect(resolve(sheet, bar, 'content', 'before')).toBeUndefined();
      dispose();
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
