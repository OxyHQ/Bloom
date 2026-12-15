/** @jest-environment jsdom */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  PINNED_TOP,
  SCROLL_LINKED,
  STACK_FALLBACK_DURATION,
  STACK_RAMP,
  STACK_TIMELINE,
  chromeStackRules,
  stackStuck,
} from '../../design-tokens/chrome-stack';
import {
  DOCK_MARK,
  DOCK_TIMELINE,
  SCROLL_LINKED as RUNTIME_SCROLL_LINKED,
  chromeStackChanged,
  chromeStackOf,
} from '../chrome-stack';
import {
  $signal,
  Collapsible,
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

// The top chrome stack on the DOM (ADR 0020, `chrome-stack.ts`, `design-tokens/chrome-stack.ts`): the toolbar and the member held under it are filled exactly
// when scrolled content lies beneath them, transparent at rest. With scroll timelines the change is CSS, linked to the scroll, on the live member's mark; without
// them an observer of that mark sets an attribute. jsdom measures no layout and draws no CSS, so these read the rules, the marks and the attributes the runtime
// sets, over a layout stub (every element 40 high, but a hidden one); the browser check (`ui/checks/chrome-stack.mjs`) sees the pixels.

// A task: the stack settles its members in a microtask after they join (before the frame paints).
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
// One line, and no padding inside parentheses: the rule as written, whatever Biome's line breaks.
const flat = (css: string) => css.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')');
const file = (name: string) => readFileSync(join(__dirname, '..', name), 'utf8');

type Entry = Pick<IntersectionObserverEntry, 'isIntersecting'> & {
  boundingClientRect: { bottom: number };
  rootBounds: { top: number };
};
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
  /** The browser says the mark is in the root (`isIntersecting`), or out of it: above its top edge (`above`, the row reached) or below. */
  say(isIntersecting: boolean, above = false) {
    this.callback([
      { isIntersecting, boundingClientRect: { bottom: above ? -5 : 900 }, rootBounds: { top: 0 } },
    ]);
  }
}
// The observers that watch the toolbar's dock (a list's window of rows, `rootMargin: 200%`, is the list's own).
const live = () =>
  FakeObserver.all.filter((o) => !o.disconnected && o.options?.rootMargin !== '200%');

/** The browser has scroll timelines (or not): what `CSS.supports` answers the runtime. */
function timelines(on: boolean) {
  (globalThis as { CSS?: unknown }).CSS = {
    supports: (condition: string) => on && condition === SCROLL_LINKED,
  };
}

/** jsdom lays nothing out: an element draws 40 high, unless it (or what holds it) is hidden, as a kept tab behind the one in front is (`display: none`). */
const isHidden = (e: Element) => !!e.closest('[hidden], [data-test-hidden]');
let restoreLayout: () => void = () => {};
beforeEach(() => {
  const rects = jest.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (
    this: Element,
  ) {
    return (isHidden(this) ? [] : [{}]) as unknown as DOMRectList;
  });
  const boxes = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    const h = isHidden(this) ? 0 : 40;
    return {
      top: 0,
      bottom: h,
      height: h,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    };
  });
  restoreLayout = () => {
    rects.mockRestore();
    boxes.mockRestore();
  };
  FakeObserver.all = [];
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
  timelines(true);
});
afterEach(() => {
  restoreLayout();
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  delete (globalThis as { CSS?: unknown }).CSS;
  document.body.replaceChildren();
});

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('the stack rules in %s', (name, sheet) => {
  // The part: from the mark's rule to the end of the fallback (the structure table drops the markers a page's build reads).
  const from = sheet.indexOf('.bl-dock-mark{');
  const end = sheet.indexOf('transition:none}}', from) + 'transition:none}}'.length;
  const part = sheet.slice(from, end);
  const linked = part.slice(part.indexOf('@supports ('), part.indexOf('@supports not ('));
  const fallback = part.slice(part.indexOf('@supports not ('));
  const gated = '.bl-top-toolbar-screen[data-dock]';
  const toolbar = '.bl-top-toolbar:not([data-presentation=content],[data-scroll-edge=none])';

  it('groups the content above a visible inset first pin with the toolbar', () => {
    expect(part).toContain('[data-stack-prefix]{background-color:color-mix(');
    expect(part).toContain('[data-dock]:not([data-top-toolbar-placement=overlay])');
  });

  it('is a part only a page that pins a row keeps', () => {
    if (name === 'the stylesheet') expect(sheet).toContain('/*needs:bl-dock-mark*/.bl-dock-mark{');
    expect(file('chrome-stack.ts')).toContain(`'${DOCK_MARK}'`);
    expect(DOCK_MARK).toBe('bl-dock-mark');
    expect(part.length).toBeGreaterThan(500);
  });

  it("links the toolbar and the live member by a scroll timeline: the fill, the edge, the member's own fill and a bar's hairline take one range", () => {
    expect(linked.startsWith(`@supports ${SCROLL_LINKED}{`)).toBe(true);
    // The mark is the subject: as high as the lead, measured from the toolbar's foot in the row's own scrollport. It is in the FLOW, just before the row's content, taking no room
    // (the negative margin takes its height back), never inside what sticks: a view timeline sees a sticky box's descendant stay put and runs its range to the end of the list.
    expect(
      part.startsWith('.bl-dock-mark{display:block;flex:none;height:0;pointer-events:none}'),
    ).toBe(true);
    // No margin takes room back (a negative margin is a hack, and a gap is the layout's way): the mark has no height, and the lead is in the animation's range.
    expect(part).not.toMatch(/\.bl-dock-mark\{[^}]*margin/);
    expect(part).not.toContain('position:absolute;inset-inline');
    // The range starts with the member's flow place AT the toolbar's foot (rest: nothing beneath, 0) and ends `STACK_RAMP` above it (1): the inset edge is the ramp above the foot.
    expect(linked).toContain(
      `.bl-dock-mark{view-timeline-inset:max(0px,calc(${PINNED_TOP} - ${STACK_RAMP}px)) 0px}`,
    );
    expect(STACK_RAMP).toBe(12);
    // The fill comes in and the edge effect goes out over the same range of the same timeline: at each frame `p` and `1 - p`.
    expect(linked).toContain(
      `${toolbar}::after{animation:bl-stack-in linear both;animation-timeline:${STACK_TIMELINE};animation-range:cover calc(100% - ${STACK_RAMP}px) cover 100%}`,
    );
    expect(linked).toContain(
      `${toolbar}::before{animation:bl-stack-out linear both;animation-timeline:${STACK_TIMELINE};animation-range:cover calc(100% - ${STACK_RAMP}px) cover 100%}`,
    );
    expect(linked).toContain('@keyframes bl-stack-in{to{opacity:1}}');
    expect(linked).toContain('@keyframes bl-stack-out{to{opacity:0}}');
    // The live member paints the surface by the same range, and a bar's own hairline gives way to the member's line.
    expect(linked).toContain(
      `.bl-top-toolbar-screen[data-dock] .bl-top-toolbar-viewport [data-sticky][data-stack-live]{animation:bl-stack-fill linear both;animation-timeline:${STACK_TIMELINE};animation-range:cover calc(100% - ${STACK_RAMP}px) cover 100%}`,
    );
    expect(linked).toContain(
      `.bl-top-toolbar-screen[data-dock]>.bl-top-toolbar:is([data-presentation=bar],[data-presentation=navigation]){animation:bl-stack-hairline linear both;animation-timeline:${STACK_TIMELINE};animation-range:cover calc(100% - ${STACK_RAMP}px) cover 100%}`,
    );
    // At rest the member is transparent: nothing is under it.
    expect(part).toContain(
      '.bl-top-toolbar-viewport [data-sticky][data-stack-live]{background-color:transparent}',
    );
    // The animation IS the change: no transition, no time, no `animation-duration` in the linked part.
    expect(linked).not.toMatch(/transition|animation-duration|\dms/);
  });

  it('scopes the timeline to the screen, so the screens of a Deck never share one', () => {
    expect(linked).toContain(`${gated}{timeline-scope:${STACK_TIMELINE}}`);
    expect(STACK_TIMELINE).toBe(DOCK_TIMELINE);
    // The sheet never names the timeline on the mark (the runtime does, on the first of each screen): two marks of one scope would resolve to none.
    expect(part).not.toContain('view-timeline-name');
    expect(part.match(/[{;]timeline-scope:/g)).toHaveLength(1);
  });

  it('links only a screen that has a timeline: a screen with nothing pinned has no dock animation, so its toolbar is the base style, at rest', () => {
    // Every rule that animates, or scopes a timeline, is on a screen that says it has one; none of the others names an animation or a timeline.
    const rules = [...part.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(
      (m) => [m[1]!.trim(), m[2]!] as const,
    );
    const animating = rules.filter(([, body]) => /animation|timeline/.test(body));
    expect(animating.length).toBeGreaterThanOrEqual(5);
    for (const [selector] of animating) {
      if (selector.startsWith('.bl-dock-mark')) continue;
      expect(selector.startsWith('.bl-top-toolbar-screen[data-dock]')).toBe(true);
    }
    // The base style of the layers is the screen at rest: the fill at nothing, the edge effect (the toolbar's own `::before`) untouched.
    const base = rules.filter(([selector]) => selector === `${toolbar}::after`);
    expect(base.length).toBeGreaterThan(0);
    expect(base[0]![1]).toContain('opacity:0');
    expect(base.every(([, body]) => !/animation|timeline/.test(body))).toBe(true);
    expect(rules.some(([selector]) => selector === `${toolbar}::before`)).toBe(false);
  });

  it('is the toolbar own box, from its top to its foot, as a layer behind the controls that is the surface the row paints', () => {
    expect(part).toContain(
      `${toolbar}::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background-color:var(--bloom-surface-raised,var(--bloom-surface,var(--background)));opacity:0}`,
    );
    expect(part).toContain(
      '.bl-top-toolbar-screen[data-dock]:not([data-top-toolbar-placement=overlay])',
    );
    expect(toolbar).toContain('[data-scroll-edge=none]');
    expect(toolbar).toContain('[data-presentation=content]');
  });

  it('keeps the observer only where the browser has no scroll timelines, as good as a callback can be', () => {
    expect(fallback.startsWith(`@supports not (${SCROLL_LINKED}){`)).toBe(true);
    // Every rule of the observer's state is in the fallback, none in the linked part; the state is the screen's (`data-stuck`), never a row's.
    expect(linked).not.toContain('data-stuck');
    expect(fallback).toContain('.bl-top-toolbar-screen[data-dock][data-stuck]');
    expect(fallback).not.toContain('data-docked');
    // The mark is the same one in every browser: the fallback sizes and places nothing of its own.
    expect(fallback).not.toContain('.bl-dock-mark');
    // The fill is there at once when content goes under the member, and leaves over the duration when it goes back out; under reduced motion it leaves at once too.
    expect(STACK_FALLBACK_DURATION).toBe(150);
    expect(fallback).toContain(
      `.bl-top-toolbar-screen[data-dock][data-stuck]>${toolbar}::after{opacity:1;transition:none}`,
    );
    expect(fallback).toContain(
      `.bl-top-toolbar-screen[data-dock][data-stuck]>${toolbar}::before{opacity:0;transition:none}`,
    );
    expect(
      fallback
        .replace(/@media\(prefers-reduced-motion:no-preference\)\{.*?\}\}/, '')
        .match(/transition:(?!none)/),
    ).toBeNull();
  });

  it('reveals a title that says `onDock` by the same timeline: hidden at rest, there as the toolbar fuses, kept where there is no row to wait for', () => {
    const title = '.bl-top-toolbar[data-title-reveal=onDock] .bl-top-toolbar-title';
    expect(linked).toContain(
      `${gated}>${title}{opacity:0;animation:bl-stack-in linear both;animation-timeline:${STACK_TIMELINE};animation-range:cover calc(100% - ${STACK_RAMP}px) cover 100%}`,
    );
    // Only a screen that has a timeline hides it: a screen with nothing pinned keeps its title.
    expect(part).not.toMatch(/(^|\})\.bl-top-toolbar\[data-title-reveal/);
    // Without scroll timelines the title follows the screen's `data-stuck` like the fill does.
    expect(fallback).toContain(`${gated}>${title}{opacity:0}`);
    expect(fallback).toContain(`[data-stuck]>${title}{opacity:1;transition:none}`);
  });

  it('is one rule set for every host: it names no host, so it applies in the document, a Deck panel, a card panel and the compact pane alike', () => {
    for (const host of [
      'bl-deck',
      'bl-card',
      'bl-chat',
      'app-shell',
      'bl-fill-h',
      'bl-navigation',
      'bl-dialog',
      'bl-floating',
      'html',
      'body',
      ':root',
      'bounded',
    ]) {
      expect(part).not.toContain(host);
    }
    // Every selector of the part starts at the toolbar, the screen or the mark.
    const selectors = [...part.matchAll(/(?:^|[{}])([^{}@]+)\{/g)]
      .map((m) => m[1]!.trim())
      .filter((s) => s !== 'to' && s !== 'from' && !s.startsWith('('));
    expect(selectors.length).toBeGreaterThan(8);
    for (const s of selectors)
      expect(s).toMatch(/^(?:\.bl-dock-mark|\.bl-top-toolbar|\.bl-top-toolbar-screen)/);
  });
});

describe('the host says where the scroller starts, the screen does the rest', () => {
  const nodes = file('nodes.css');

  it("the toolbar foot is one variable for every host: the frame's gap the toolbar is held at and the toolbar's row; a bounded pane says its gap is 0", () => {
    expect(flat(nodes)).toContain(
      ':where(.bl-top-toolbar-screen:has(> .bl-top-toolbar)) { --bl-chrome-top: calc(var(--bl-frame-top, 0px) + var(--bl-reading-top, var(--bl-top-toolbar-inset, 56px))); --bl-chrome-stack: calc(var(--bl-chrome-top) + var(--bl-stack-pinned, 0px)); }',
    );
    const rule = nodes.slice(
      nodes.indexOf(':where(.bl-top-toolbar-screen:has(> .bl-top-toolbar)) {'),
    );
    expect(rule.slice(0, rule.indexOf('}'))).not.toMatch(/deck|card|chat|bounded|fill-h|html/);
    // The only thing a bounded host says: its pane scrolls, and the frame's gap is outside it.
    expect(flat(nodes)).toMatch(/\.bl-deck-part \{[^}]*overflow-y: auto;[^}]*--bl-frame-top: 0px;/);
  });

  it('a pinned row and a sticky view are held by ONE rule, at the same place: the one variable', () => {
    const sheet = flat(nodes);
    // One rule for what the list pins and what a view pins: the attribute says it, the stylesheet holds it.
    expect(sheet).toContain(
      '[data-sticky="top"] { position: sticky; top: var(--bl-chrome-top, var(--bl-frame-top, 0px)); z-index: 1; }',
    );
    // The list's pinned row is `display: contents`: its content sticks, in the body's flow, and the mark is that content's sibling before it.
    expect(sheet).toContain('.bl-vlist-body > .bl-vlist-row[data-pinned] { display: contents; }');
    // A view pinned in a screen's content is the screen's strip: drawn on the surface by Bloom, so no screen paints its own; one outside it (a column of the shell) is not.
    expect(sheet).toContain(
      '.bl-top-toolbar-viewport [data-sticky="top"] { background-color: var(--bloom-surface, var(--background)); }',
    );
    // No second spelling of it: the list's rule holds no position of its own.
    expect(sheet).not.toMatch(/\.bl-vlist-row\[data-sticky\] \{[^}]*position: sticky/);
    expect(PINNED_TOP.replace(/,/g, ', ')).toBe('var(--bl-chrome-top, var(--bl-frame-top, 0px))');
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(() => m$sticky(Text('bar')), host);
    const bar = host.querySelector('.bl-text') as HTMLElement;
    expect(bar.getAttribute('data-sticky')).toBe('top');
    // The view holds no inline position or offset of its own.
    expect(bar.style.position).toBe('');
    expect(bar.style.top).toBe('');
    dispose();
  });

  it("a pinned row is not pushed down twice: nothing pads the content for the toolbar, the row holds at the toolbar's foot in whatever scrolls the screen", () => {
    const sheet = flat(nodes);
    // A sticky `top` counts from the scroller's content box, after its padding: a scroller padded by the toolbar's height AND a `top` of the toolbar's height put a pinned strip
    // twice that far down (seen on the Pixel: a strip at 112 under a 56 toolbar). The toolbar is in the flow, so there is no such padding at all.
    expect(sheet).not.toMatch(/padding-block-start: var\(--bl-top-toolbar-inset/);
    expect(sheet).not.toMatch(/--bl-pin-top|--bl-scroll-lead/);
    expect(sheet).not.toMatch(/:is\(\.bl-scroll, \.bl-vlist\)::before/);
  });

  it("a chat shell's page publishes its fill as the surface, so a strip, a toolbar and a banner are the page's colour", () => {
    const sheet = flat(nodes);
    expect(sheet).toContain('.bl-chat-pane { --bloom-surface: var(--bl-panel-body);');
    // The card panel publishes it the same way.
    expect(sheet).toMatch(
      /\.bl-card-panel \{ --bl-card-radius: var\(--bl-panel-radius\); background: var\(--bl-panel-body\);[^}]*--bloom-surface: var\(--bl-panel-body\);/,
    );
  });

  it("the page's panel is the card's colour as the material paints it, from the paint engine, in each scheme (the original page in the dark: rgb(23, 52, 78))", () => {
    // The page's rule declares both, as light-dark() pairs, beside the page's other surface paints.
    const pair = (name: string) => {
      const m = STYLESHEET.match(
        new RegExp(
          `${name}:light-dark\\(rgb\\((\\d+), (\\d+), (\\d+)\\),rgb\\((\\d+), (\\d+), (\\d+)\\)\\)`,
        ),
      );
      expect(m).not.toBeNull();
      return { light: m!.slice(1, 4).map(Number), dark: m!.slice(4, 7).map(Number) };
    };
    const fill = pair('--bl-panel-fill');
    const body = pair('--bl-panel-body');
    // The published fill is the card's tint (0.72) over the page as it is: the fallback palette's dark card rgb(75 41 71) over rgb(31 3 29).
    expect(fill.dark).toEqual([63, 30, 59]);
    // What the panel shows is that tint over the page through the material's filter: lighter than what it publishes.
    for (const mode of ['light', 'dark'] as const)
      expect(body[mode].reduce((a, b) => a + b)).toBeGreaterThan(
        fill[mode].reduce((a, b) => a + b),
      );
    // No rule makes the panel's colour of its own from the variables any more.
    expect(STYLESHEET).not.toContain('--bl-panel-fill: light-dark(color-mix');
  });

  it('the mark carries the class the stylesheet names it by, so its rules reach it (seen on the Pixel: a mark with no box left the toolbar half docked at rest)', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { mark, dispose } = await screen(host);
    expect(mark).not.toBeNull();
    expect(mark.classList.contains('bl-dock-mark')).toBe(true);
    // Every rule that sizes, places or names the mark selects it by that class.
    expect(chromeStackRules()).toContain('.bl-dock-mark{display:block;');
    dispose();
  });

  it("the mark is in the flow before the sticky content, never inside it (seen on the Pixel: a view timeline never sees a sticky box's descendant leave)", async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { mark, dispose } = await screen(host);
    const content = mark.nextElementSibling as HTMLElement;
    expect(content.getAttribute('data-sticky')).toBe('top');
    expect(mark.closest('[data-sticky]')).toBeNull();
    expect(mark.parentElement?.hasAttribute('data-pinned')).toBe(true);
    // The row's own content is the first thing the row drew; the mark is put before it.
    expect(mark.parentElement?.firstElementChild).toBe(mark);
    dispose();
  });

  it("the bottom toolbar's edge layer carries the surface in every host, so what runs under it fades into the bar", () => {
    const sheet = flat(nodes);
    // Every overlay bottom toolbar's edge layer is the surface's gradient (`--bl-edge-fade`, the scope's surface, else the page's background).
    expect(sheet).toMatch(
      /\.bl-bottom-toolbar-screen\[data-bottom-toolbar-placement="overlay"\]:not\(\[data-bottom-toolbar-scroll-edge="none"\]\) > \.bl-screen-bottom-toolbar::before \{[^}]*background-image: var\(--bl-edge-fade\);/,
    );
    expect(STYLESHEET).toContain(
      '.bl-screen-bottom-toolbar,.bl-bottom-bar{--bl-reading-transition:72px;--bl-edge-fade:linear-gradient(to top, color-mix(in srgb, var(--bloom-surface,var(--background))',
    );
    // A top edge has no fill of its own (a profile's header floats over its banner: its `auto` edge is 0 at rest, `top-edge-scroll.test.ts`).
    expect(sheet).not.toMatch(/\.bl-top-toolbar[^{]*::before \{[^}]*background-color/);
  });

  it("the bars have no z-index: they are after the content, which is its own stacking context, and under the card's veil that cuts its rounded corners", () => {
    const sheet = flat(nodes);
    expect(/\.bl-card-veil \{[^}]*z-index: (\d+);/.exec(sheet)).not.toBeNull();
    for (const head of [
      '.bl-top-toolbar-screen > .bl-top-toolbar {',
      '.bl-screen-bottom-toolbar {',
    ]) {
      const at = sheet.indexOf(head);
      expect(at).toBeGreaterThan(-1);
      expect(sheet.slice(at, sheet.indexOf('}', at))).not.toContain('z-index');
    }
    expect(sheet).toMatch(/\.bl-top-toolbar-viewport \{[^}]*isolation: isolate;/);
  });

  it('the row paints the surface fill the toolbar layer takes', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(() => m$background(Text('tabs'), 'surfaceFill'), host);
    const painted = (host.querySelector('.bl-text') as HTMLElement).getAttribute('style') ?? '';
    expect(flat(painted)).toContain('var(--bloom-surface, var(--bloom-page))');
    dispose();
  });

  it('the runtime and the stylesheet ask the browser for the same pieces', () => {
    expect(RUNTIME_SCROLL_LINKED).toBe(SCROLL_LINKED);
  });
});

/** A screen with a toolbar and a list that pins its first row, in whatever the host is: a document, a Deck panel, a card panel, a compact pane. */
async function screen(host: HTMLElement, items: string[] = ['tabs', 'a', 'b']) {
  const dispose = mount(
    (() =>
      m$topToolbar(
        m$stickyIndices(
          VirtualList(items, ({ item }) => Text(item as string)),
          [0],
        ),
        TopToolbar('Profile'),
      )) as never,
    host,
  );
  await flush();
  await flush();
  const root = host.querySelector('.bl-top-toolbar-screen') as HTMLElement;
  return {
    root,
    dispose,
    mark: root.querySelector('.bl-vlist-row[data-pinned] > bl-dock-mark') as HTMLElement,
  };
}

describe('with scroll timelines, the live member of each screen is its timeline', () => {
  it('names the mark of a pinned list row, on the row and not on the toolbar', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { root, mark, dispose } = await screen(host);
    expect(mark.style.getPropertyValue('view-timeline-name')).toBe('--bl-dock');
    expect(mark.parentElement?.hasAttribute('data-pinned')).toBe(true);
    // The toolbar is a direct child of the screen the timeline is scoped to; the mark is in the screen's viewport.
    expect(root.querySelector(':scope > .bl-top-toolbar')).not.toBeNull();
    expect(root.querySelector(':scope > .bl-top-toolbar-viewport bl-dock-mark')).toBe(mark);
    // No observer, no attribute: nothing runs per frame and nothing is set when the row docks.
    expect(live()).toHaveLength(0);
    expect(root.hasAttribute('data-stuck')).toBe(false);
    dispose();
  });

  it('keeps the screens of a Deck apart: each panel is a screen with its own first mark, scoped to it', async () => {
    const row = document.createElement('div');
    row.className = 'bl-deck-row';
    const panels = ['one', 'two'].map(() => {
      const panel = document.createElement('div');
      panel.className = 'bl-deck-panel';
      row.append(panel);
      return panel;
    });
    document.body.append(row);
    const [a, b] = await Promise.all(panels.map((p) => screen(p)));
    const marks = [a!.mark, b!.mark];
    expect(marks.map((m) => m.style.getPropertyValue('view-timeline-name'))).toEqual([
      '--bl-dock',
      '--bl-dock',
    ]);
    // Each mark belongs to the screen of its own panel: a name looked up from one toolbar finds the mark of its own scope only.
    expect(marks.map((m) => m.closest('.bl-top-toolbar-screen'))).toEqual([a!.root, b!.root]);
    expect(a!.root).not.toBe(b!.root);
    expect(a!.root.contains(b!.mark)).toBe(false);
    a!.dispose();
    b!.dispose();
  });

  it('the same in a card panel and in the compact pane: one runtime, no host named', async () => {
    for (const cls of [
      'bl-card bl-card-panel',
      'bl-chat-pane',
      'bl-navigation-screens',
      'bl-dialog-root',
    ]) {
      const host = document.createElement('div');
      host.className = cls;
      document.body.append(host);
      const { mark, dispose } = await screen(host);
      expect(mark.style.getPropertyValue('view-timeline-name')).toBe('--bl-dock');
      dispose();
      host.remove();
    }
    expect(file('chrome-stack.ts')).not.toMatch(/deck|card-panel|chat-pane|navigation-screens/i);
  });

  it("names one mark per screen, the live member's: a second pinned row takes none, and takes the name when the first goes", async () => {
    const [pinned, setPinned] = $signal([0, 2]);
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(
      (() =>
        m$topToolbar(
          m$stickyIndices(
            VirtualList(['tabs', 'a', 'search'], ({ item }) => Text(item as string)),
            pinned as never,
          ),
          TopToolbar('x'),
        )) as never,
      host,
    );
    await flush();
    await flush();
    const [first, second] = [...host.querySelectorAll(DOCK_MARK)] as HTMLElement[];
    expect(first!.style.getPropertyValue('view-timeline-name')).toBe('--bl-dock');
    expect(second!.style.getPropertyValue('view-timeline-name')).toBe('none');
    setPinned([2]);
    await flush();
    const left = host.querySelector(DOCK_MARK) as HTMLElement;
    expect(left.style.getPropertyValue('view-timeline-name')).toBe('--bl-dock');
    dispose();
  });

  it('takes the mark away with the row: a list that stops pinning, and a view whose edge becomes the bottom', async () => {
    const [pinned, setPinned] = $signal([0]);
    const host = document.createElement('div');
    document.body.append(host);
    const unpin = mount(
      (() =>
        m$topToolbar(
          m$stickyIndices(
            VirtualList(['tabs', 'a'], ({ item }) => Text(item as string)),
            pinned as never,
          ),
          TopToolbar('x'),
        )) as never,
      host,
    );
    await flush();
    await flush();
    expect(host.querySelectorAll(DOCK_MARK)).toHaveLength(1);
    setPinned([]);
    await flush();
    expect(host.querySelectorAll(DOCK_MARK)).toHaveLength(0);
    unpin();

    // A view pinned with `.sticky` holds itself and docks nothing: it has no mark (its mark would be inside what sticks), and its edge is the attribute the stylesheet reads.
    const [edge, setEdge] = $signal<string>('top');
    const other = document.createElement('div');
    document.body.append(other);
    const dispose = mount(() => m$sticky(VStack(Text('x')), edge), other);
    expect(other.querySelectorAll(DOCK_MARK)).toHaveLength(0);
    expect(other.querySelector('[data-sticky]')?.getAttribute('data-sticky')).toBe('top');
    setEdge('bottom');
    await flush();
    expect(other.querySelector('[data-sticky]')?.getAttribute('data-sticky')).toBe('bottom');
    dispose();
  });

  it('a view pinned outside any screen has no mark and watches nothing', async () => {
    const other = document.createElement('div');
    document.body.append(other);
    const dispose = mount(() => m$sticky(VStack(Text('x')), 'top'), other);
    expect(other.querySelector(DOCK_MARK)).toBeNull();
    expect(live()).toHaveLength(0);
    dispose();
  });
});

describe("without scroll timelines, an observer of the live mark sets the screen's state, from the scroller of the row", () => {
  beforeEach(() => timelines(false));

  it('observes the mark with the line where the row holds: content lies beneath the stack once the mark has gone up past it', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { root, mark, dispose } = await screen(host);
    expect(mark.style.getPropertyValue('view-timeline-name')).toBe('');
    expect(live()).toHaveLength(1);
    expect(live()[0]!.targets).toEqual([mark]);
    // The root's top edge is moved down to where the row holds (the fake DOM has no layout: the row holds at 0 here), no lead: at rest nothing is beneath.
    expect(live()[0]!.options?.rootMargin).toBe('-0px 0px 0px 0px');
    // The document scrolls here: the window is the root.
    expect(live()[0]!.options?.root).toBeNull();
    // The mark is in the flow before the row, so it is below the line until the row is reached, and above it from then on.
    live()[0]!.say(true);
    expect(root.hasAttribute('data-stuck')).toBe(false);
    live()[0]!.say(false, true);
    expect(root.hasAttribute('data-stuck')).toBe(true);
    live()[0]!.say(true);
    expect(root.hasAttribute('data-stuck')).toBe(false);
    dispose();
  });

  it('in a panel whose column scrolls, the column is the root', async () => {
    const panel = document.createElement('div');
    panel.className = 'bl-deck-panel';
    const column = document.createElement('div');
    column.style.overflowY = 'auto';
    panel.append(column);
    document.body.append(panel);
    const { dispose } = await screen(column);
    expect(live()[0]!.options?.root).toBe(column);
    dispose();
  });

  it('leaves no state behind when the row goes', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { root, mark, dispose } = await screen(host);
    live()[0]!.say(false, true);
    expect(root.hasAttribute('data-stuck')).toBe(true);
    mark.remove();
    expect(live()).toHaveLength(0);
    expect(root.hasAttribute('data-stuck')).toBe(false);
    dispose();
  });

  it('is not stuck, and nothing throws, where there is no observer either', async () => {
    delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    const host = document.createElement('div');
    document.body.append(host);
    const { root, dispose } = await screen(host);
    expect(root.hasAttribute('data-stuck')).toBe(false);
    expect(root.querySelector('.bl-vlist-row[data-pinned]')).not.toBeNull();
    dispose();
  });
});

describe('a bar that is opaque already', () => {
  it('is left as it is: the rules do not name it', () => {
    const bar = m$presentation(TopToolbar('Bar'), 'bar') as HTMLElement;
    expect(bar.dataset.presentation).toBe('bar');
    expect(chromeStackRules()).toContain('[data-presentation="bar"]');
  });
});

/** A screen with a toolbar whose content is `content` (what a Mention screen is: `content.topToolbar(TopToolbar(…))`). */
const withToolbar = (content: Parameters<typeof m$topToolbar>[0]) =>
  m$topToolbar(content, TopToolbar('Screen'));
const list = (items: string[], pinned?: number[]) => {
  const l = VirtualList(items, ({ item }) => Text(item as string));
  return pinned ? m$stickyIndices(l, pinned) : l;
};
const screensOf = (host: HTMLElement) => [
  ...host.querySelectorAll<HTMLElement>('.bl-top-toolbar-screen'),
];
const named = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>(DOCK_MARK)].filter(
    (m) => m.style.getPropertyValue('view-timeline-name') === '--bl-dock',
  );

describe('which screens have a timeline, in the structures Mention draws', () => {
  const mountIn = async (build: () => Node, host = document.createElement('div')) => {
    document.body.append(host);
    const dispose = mount(build as never, host);
    await flush();
    await flush();
    return { host, dispose };
  };

  it('a screen with its pinned row below other content (a profile) has a timeline; a screen with nothing pinned (post detail, activity) has none', async () => {
    const profile = await mountIn(
      () =>
        withToolbar(
          VStack(Text('banner'), Text('summary'), list(['tabs', 'a', 'b'], [0])),
        ) as never,
    );
    const activity = await mountIn(() => withToolbar(list(['a', 'b', 'c'])) as never);
    expect(screensOf(profile.host).map((s) => s.hasAttribute('data-dock'))).toEqual([true]);
    expect(screensOf(activity.host).map((s) => s.hasAttribute('data-dock'))).toEqual([false]);
    expect(activity.host.querySelector(DOCK_MARK)).toBeNull();
    // The toolbar of the screen with nothing pinned is the one the rules do not animate: it has no `data-dock` screen above it.
    expect(activity.host.querySelector('.bl-top-toolbar-screen[data-dock]')).toBeNull();
    profile.dispose();
    activity.dispose();
  });

  it('a screen whose pinned row is its first (Home, Explore, Search: the tab strip) has a timeline too, and it is TRANSPARENT at rest: the strip rests at the toolbar foot with nothing beneath', async () => {
    const home = await mountIn(() => withToolbar(list(['strip', 'post', 'post'], [0])) as never);
    expect(screensOf(home.host).map((s) => s.hasAttribute('data-dock'))).toEqual([true]);
    // At rest the row is at the toolbar's foot (distance 0): nothing lies beneath, so the stack is not filled (it was "docked at rest" before ADR 0020, which
    // left Home's toolbar opaque once its strip folded away). Content going under it fills it over the ramp.
    expect(stackStuck(0)).toBe(0);
    expect(stackStuck(300)).toBe(0);
    expect(stackStuck(-STACK_RAMP)).toBe(1);
    expect(stackStuck(-300)).toBe(1);
    expect(stackStuck(-STACK_RAMP / 2)).toBeCloseTo(0.5, 5);
    home.dispose();
  });

  it("a view held outside a screen docks nothing: the shell's sticky columns and a rail's search box are held by the stylesheet and carry no mark", async () => {
    const shell = await mountIn(
      () =>
        VStack(
          m$sticky(VStack(Text('sidebar')), 'top'),
          m$sticky(VStack(Text('rail search')), 'top'),
          withToolbar(list(['strip', 'a'], [0])),
        ) as never,
    );
    // The two views are held (the attribute the one rule reads) and have no mark: only a row the list pins docks a toolbar.
    const held = [...shell.host.querySelectorAll('[data-sticky="top"]')].filter(
      (e) => !e.closest('.bl-top-toolbar-screen'),
    );
    expect(held).toHaveLength(2);
    const marks = [...shell.host.querySelectorAll<HTMLElement>(DOCK_MARK)];
    expect(marks.every((m) => m.closest('.bl-top-toolbar-screen'))).toBe(true);
    // One timeline in the whole shell: the screen's own.
    expect(named(shell.host)).toHaveLength(1);
    expect(named(shell.host)[0]!.closest('.bl-top-toolbar-screen')).toBe(screensOf(shell.host)[0]);
    expect(shell.host.querySelectorAll('[data-dock]')).toHaveLength(1);
    shell.dispose();
  });

  it("a view held in the toolbar itself docks nothing: only a row of the screen's content does", async () => {
    const screen = await mountIn(
      () => m$topToolbar(Text('content'), m$sticky(TopToolbar('Screen'), 'top')) as never,
    );
    expect(screen.host.querySelector(DOCK_MARK)).toBeNull();
    expect(screen.host.querySelector('[data-dock]')).toBeNull();
    screen.dispose();
  });

  it('nested screens: the inner one that holds the pinned row has the timeline, the outer one that holds none does not capture it', async () => {
    const nested = await mountIn(
      () => withToolbar(withToolbar(VStack(Text('banner'), list(['tabs', 'a'], [0])))) as never,
    );
    const [outer, inner] = screensOf(nested.host);
    expect(outer!.contains(inner!)).toBe(true);
    expect(inner!.hasAttribute('data-dock')).toBe(true);
    expect(outer!.hasAttribute('data-dock')).toBe(false);
    expect(named(nested.host)).toHaveLength(1);
    expect(named(nested.host)[0]!.closest('.bl-top-toolbar-screen')).toBe(inner);
    nested.dispose();
  });

  it('Deck panels: each panel is a screen with its own timeline, and a panel with nothing pinned has none', async () => {
    const row = document.createElement('div');
    row.className = 'bl-deck-row';
    document.body.append(row);
    const panels = ['a', 'b', 'c'].map(() => {
      const p = document.createElement('div');
      p.className = 'bl-deck-panel';
      row.append(p);
      return p;
    });
    const dispose = [
      mount((() => withToolbar(list(['tabs', 'x'], [0]))) as never, panels[0]!),
      mount((() => withToolbar(list(['tabs', 'y'], [0]))) as never, panels[1]!),
      mount((() => withToolbar(list(['x', 'y']))) as never, panels[2]!),
    ];
    await flush();
    await flush();
    expect(
      panels.map((p) => p.querySelector('.bl-top-toolbar-screen')?.hasAttribute('data-dock')),
    ).toEqual([true, true, false]);
    expect(named(row)).toHaveLength(2);
    expect(new Set(named(row).map((m) => m.closest('.bl-top-toolbar-screen'))).size).toBe(2);
    for (const d of dispose) d();
  });

  it('the screen stops having a timeline when its pinned row goes, and takes the next mark when there is one', async () => {
    const [pinned, setPinned] = $signal<number[]>([0]);
    const screen = await mountIn(() => withToolbar(list(['tabs', 'a'], pinned as never)) as never);
    const root = screensOf(screen.host)[0]!;
    expect(root.hasAttribute('data-dock')).toBe(true);
    setPinned([]);
    await flush();
    expect(root.hasAttribute('data-dock')).toBe(false);
    setPinned([0]);
    await flush();
    expect(root.hasAttribute('data-dock')).toBe(true);
    screen.dispose();
  });

  it('without scroll timelines the screen still says it has a live member, names no timeline, and watches that member alone', async () => {
    timelines(false);
    const screen = await mountIn(() => withToolbar(list(['tabs', 'a'], [0])) as never);
    expect(screen.host.querySelectorAll('[data-dock]')).toHaveLength(1);
    expect(named(screen.host)).toHaveLength(0);
    expect(live()).toHaveLength(1);
    screen.dispose();
  });
});

describe('the stack knows its members live (ADR 0020)', () => {
  const mountIn = async (build: () => Node) => {
    const host = document.createElement('div');
    document.body.append(host);
    const dispose = mount(build as never, host);
    await flush();
    await flush();
    return { host, dispose, root: host.querySelector('.bl-top-toolbar-screen') as HTMLElement };
  };

  it("publishes the live member's height for what sits under the stack (`--bl-stack-pinned`: the floating line, a row's scroll margin)", async () => {
    const { root, dispose } = await mountIn(() => withToolbar(list(['tabs', 'a'], [0])) as never);
    expect(root.style.getPropertyValue('--bl-stack-pinned')).toBe('40px');
    expect(root.querySelector('[data-sticky][data-stack-live]')?.textContent).toBe('tabs');
    dispose();
  });

  it('a kept tab behind the one in front is never live: the strip of the tab in front fills the stack, whichever list was built first', async () => {
    // Home's TabContent keeps each tab's feed, each with its strip pinned; the one behind is `display: none` (here `data-test-hidden`).
    const { host, root, dispose } = await mountIn(
      () =>
        withToolbar(
          VStack(
            list(['tabs of the first tab', 'a'], [0]),
            list(['tabs of the second tab', 'b'], [0]),
          ),
        ) as never,
    );
    const lists = [...host.querySelectorAll<HTMLElement>('.bl-vlist')];
    expect(named(host).map((m) => m.nextElementSibling?.textContent)).toEqual([
      'tabs of the first tab',
    ]);
    // The second tab chosen: the first is hidden. The stack hears it (a ResizeObserver in a browser, at once) and the live member is the shown one.
    lists[0]!.setAttribute('data-test-hidden', '');
    chromeStackChanged(lists[0]!);
    expect(named(host).map((m) => m.nextElementSibling?.textContent)).toEqual([
      'tabs of the second tab',
    ]);
    expect(root.hasAttribute('data-dock')).toBe(true);
    // Both hidden: nothing is live, the toolbar is what its own edge says.
    lists[1]!.setAttribute('data-test-hidden', '');
    chromeStackChanged(lists[1]!);
    expect(named(host)).toEqual([]);
    expect(root.hasAttribute('data-dock')).toBe(false);
    expect(root.style.getPropertyValue('--bl-stack-pinned')).toBe('');
    dispose();
  });

  it("a strip folded by its Collapsible leaves the stack in the same turn (Home's logo tap): no live member, no held height, the toolbar transparent at rest", async () => {
    const [open, setOpen] = $signal(true);
    const { root, dispose } = await mountIn(
      () =>
        withToolbar(
          m$stickyIndices(
            VirtualList(['strip', 'a'], ({ item }) =>
              item === 'strip' ? Collapsible(open, Text('For you')) : Text(item as string),
            ),
            [0],
          ),
        ) as never,
    );
    expect(root.hasAttribute('data-dock')).toBe(true);
    expect(chromeStackOf(root)?.live).toBe(0);
    // Folded: the Collapsible tells the stack as it shuts, before its height has closed (jsdom keeps it 40 high: only the fold says it).
    setOpen(false);
    await Promise.resolve();
    expect(root.hasAttribute('data-dock')).toBe(false);
    expect(root.querySelector('[data-stack-live]')).toBeNull();
    expect(root.style.getPropertyValue('--bl-stack-pinned')).toBe('');
    expect(chromeStackOf(root)).toMatchObject({ live: -1, stuck: 0, fill: 0, memberFill: 0 });
    // Unfolded: the strip is live again.
    setOpen(true);
    await Promise.resolve();
    expect(root.hasAttribute('data-dock')).toBe(true);
    expect(chromeStackOf(root)?.live).toBe(0);
    dispose();
  });
});

describe('one source of top chrome state (ADR 0020)', () => {
  const SRC = join(__dirname, '..');
  const runtime = readdirSync(SRC).filter(
    (f) => /\.ts$/.test(f) && !/\.generated\.ts$|\.d\.ts$/.test(f),
  );

  it('no runtime file but the stack names the timeline, marks a member, says a screen is stuck or publishes the held height', () => {
    const owned =
      /data-dock\b|data-stuck|data-docked|view-timeline-name|--bl-stack-pinned|data-stack-live|customElements\.define\(DOCK_MARK/;
    const offenders = runtime.filter((f) => f !== 'chrome-stack.ts' && owned.test(file(f)));
    expect(offenders).toEqual([]);
  });

  it("no runtime file measures the chrome again: no pinned row heights summed, no dock mark read but the stack's", () => {
    const measures =
      /pinnedHeight|querySelectorAll<HTMLElement>\('\.bl-dock-mark'\)|'\.bl-dock-mark'|from '\.\/dock'/;
    const offenders = runtime.filter((f) => f !== 'chrome-stack.ts' && measures.test(file(f)));
    expect(offenders).toEqual([]);
    expect(runtime).not.toContain('dock.ts');
    // The stylesheet reads the stack's height, never a list's own measure of its pinned row.
    expect(file('nodes.css')).not.toContain('anchor-size(');
  });
});
