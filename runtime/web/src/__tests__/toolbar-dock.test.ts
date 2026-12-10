/** @jest-environment jsdom */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  PINNED_TOP,
  SCROLL_LINKED,
  TOOLBAR_DOCK_DURATION,
  TOOLBAR_DOCK_FALLBACK_LEAD,
  TOOLBAR_DOCK_LEAD,
  TOOLBAR_DOCK_TIMELINE,
  dockProgress,
  toolbarDockRules,
} from '../../design-tokens/toolbar-dock';
import { DOCK_MARK, DOCK_TIMELINE, SCROLL_LINKED as RUNTIME_SCROLL_LINKED } from '../dock';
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

// A top toolbar docks with the row pinned under it (`design-tokens/toolbar-dock.ts`): the toolbar is the row's surface while the row is held under it and floats
// (transparent, with its edge effect) before. With scroll timelines the change is CSS, linked to the scroll; without them the observer sets an attribute. jsdom measures no
// layout and draws no CSS, so these read the rules, the marks and the attribute the runtime sets; none of it is seen in a browser.

const flush = () => Promise.resolve();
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

beforeEach(() => {
  FakeObserver.all = [];
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
  timelines(true);
});
afterEach(() => {
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  delete (globalThis as { CSS?: unknown }).CSS;
  document.body.replaceChildren();
});

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('the dock rules in %s', (name, sheet) => {
  // The part: from the mark's rule to the end of the fallback (the structure table drops the markers a page's build reads).
  const from = sheet.indexOf('.bl-dock-mark{');
  const end = sheet.indexOf('transition:none}}', from) + 'transition:none}}'.length;
  const part = sheet.slice(from, end);
  const linked = part.slice(part.indexOf('@supports ('), part.indexOf('@supports not ('));
  const fallback = part.slice(part.indexOf('@supports not ('));
  const gated = '.bl-top-toolbar-screen[data-dock]';
  const toolbar =
    '.bl-top-toolbar:not([data-presentation=bar],[data-presentation=navigation],[data-presentation=content])';

  it('is a part only a page that pins a row keeps', () => {
    if (name === 'the stylesheet') expect(sheet).toContain('/*needs:bl-dock-mark*/.bl-dock-mark{');
    expect(file('dock.ts')).toContain(`'${DOCK_MARK}'`);
    expect(DOCK_MARK).toBe('bl-dock-mark');
    expect(part.length).toBeGreaterThan(500);
  });

  it('links the toolbar to the row by a scroll timeline: the fill and the edge effect take one range, only opacity moves', () => {
    expect(linked.startsWith(`@supports ${SCROLL_LINKED}{`)).toBe(true);
    // The mark is the subject: as high as the lead, measured from the toolbar's foot in the row's own scrollport. It is in the FLOW, just before the row's content, taking no room
    // (the negative margin takes its height back), never inside what sticks: a view timeline sees a sticky box's descendant stay put and runs its range to the end of the list.
    expect(
      part.startsWith('.bl-dock-mark{display:block;flex:none;height:0;pointer-events:none}'),
    ).toBe(true);
    // No margin takes room back (a negative margin is a hack, and a gap is the layout's way): the mark has no height, and the lead is in the animation's range.
    expect(part).not.toMatch(/\.bl-dock-mark\{[^}]*margin/);
    expect(part).not.toContain('position:absolute;inset-inline');
    expect(linked).toContain(`.bl-dock-mark{view-timeline-inset:${PINNED_TOP} 0px}`);
    expect(TOOLBAR_DOCK_LEAD).toBe(12);
    // The fill comes in and the edge effect goes out over the same range of the same timeline: at each frame `p` and `1 - p`.
    expect(linked).toContain(
      `${toolbar}::after{animation:bl-dock-in linear both;animation-timeline:${TOOLBAR_DOCK_TIMELINE};animation-range:cover calc(100% - ${TOOLBAR_DOCK_LEAD}px) cover 100%}`,
    );
    expect(linked).toContain(
      `${toolbar}::before{animation:bl-dock-out linear both;animation-timeline:${TOOLBAR_DOCK_TIMELINE};animation-range:cover calc(100% - ${TOOLBAR_DOCK_LEAD}px) cover 100%}`,
    );
    expect(linked).toContain('@keyframes bl-dock-in{to{opacity:1}}');
    expect(linked).toContain('@keyframes bl-dock-out{to{opacity:0}}');
    // The animation IS the change: no transition, no time, no `animation-duration`, and nothing but opacity in the keyframes.
    expect(linked).not.toMatch(/transition|animation-duration|\dms/);
    expect(
      linked
        .match(/@keyframes[^{]+\{(.*?)\}\}/g)
        ?.every((k) => /^@keyframes[^{]+\{to\{opacity:[01]\}\}$/.test(k)),
    ).toBe(true);
  });

  it('scopes the timeline to the screen, so the screens of a Deck never share one', () => {
    expect(linked).toContain(`${gated}{timeline-scope:${TOOLBAR_DOCK_TIMELINE}}`);
    expect(TOOLBAR_DOCK_TIMELINE).toBe(DOCK_TIMELINE);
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
    expect(animating.length).toBeGreaterThanOrEqual(3);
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
      `${toolbar}::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background-color:var(--bloom-surface,var(--background));opacity:0}`,
    );
    // A bar that is opaque already and the app's own view are left alone.
    expect(toolbar).toContain('[data-presentation=bar]');
    expect(toolbar).toContain('[data-presentation=navigation]');
    expect(toolbar).toContain('[data-presentation=content]');
  });

  it('keeps the observer only where the browser has no scroll timelines, as good as a callback can be', () => {
    expect(fallback.startsWith(`@supports not (${SCROLL_LINKED}){`)).toBe(true);
    // Every rule of the observer's state is in the fallback, none in the linked part.
    expect(linked).not.toContain('data-docked');
    expect(fallback).toContain('[data-docked]');
    // It flips before the row arrives: the observer's line is `TOOLBAR_DOCK_FALLBACK_LEAD` below where the row holds (dock.ts says the same number).
    expect(TOOLBAR_DOCK_FALLBACK_LEAD).toBeGreaterThan(TOOLBAR_DOCK_LEAD);
    expect(file('dock.ts')).toContain(
      `const TOOLBAR_DOCK_FALLBACK_LEAD = ${TOOLBAR_DOCK_FALLBACK_LEAD};`,
    );
    // The mark is the same one in every browser: the fallback sizes and places nothing of its own.
    expect(fallback).not.toContain('.bl-dock-mark');
    // The fill is there at once when docked, and leaves over the duration when the row is released; under reduced motion it leaves at once too.
    expect(TOOLBAR_DOCK_DURATION).toBe(150);
    expect(fallback).toContain(
      `@media(prefers-reduced-motion:no-preference){${toolbar}::after,${toolbar}::before,.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-pinned])>.bl-top-toolbar[data-title-reveal=onDock] .bl-top-toolbar-title{transition:opacity 150ms ease-out}}`,
    );
    expect(fallback).toContain(
      `.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-docked])>${toolbar}::after{opacity:1;transition:none}`,
    );
    expect(fallback).toContain(
      `.bl-top-toolbar-screen:has(>.bl-top-toolbar-viewport [data-docked])>${toolbar}::before{opacity:0;transition:none}`,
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
      `${gated}>${title}{opacity:0;animation:bl-dock-in linear both;animation-timeline:${TOOLBAR_DOCK_TIMELINE};animation-range:cover calc(100% - ${TOOLBAR_DOCK_LEAD}px) cover 100%}`,
    );
    // Only a screen that has a timeline hides it: a screen with nothing pinned keeps its title.
    expect(part).not.toMatch(/(^|\})\.bl-top-toolbar\[data-title-reveal/);
    // Without scroll timelines the title follows the row's `data-docked` like the fill does.
    expect(fallback).toContain(`[data-pinned])>${title}{opacity:0}`);
    expect(fallback).toContain(`[data-docked])>${title}{opacity:1;transition:none}`);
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
      .filter((s) => s !== 'to' && !s.startsWith('('));
    expect(selectors.length).toBeGreaterThan(8);
    for (const s of selectors)
      expect(s).toMatch(/^(?:\.bl-dock-mark|\.bl-top-toolbar|\.bl-top-toolbar-screen)/);
  });
});

describe('the host says where the scroller starts, the screen does the rest', () => {
  const nodes = file('nodes.css');

  it("the toolbar foot is one variable for every host: the frame's gap the toolbar is held at and the toolbar's row; a bounded pane says its gap is 0", () => {
    expect(flat(nodes)).toContain(
      ':where(.bl-top-toolbar-screen:has(> .bl-top-toolbar)) { --bl-chrome-top: calc(var(--bl-frame-top, 0px) + var(--bl-reading-top, var(--bl-top-toolbar-inset, 56px))); }',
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
    expect(sheet).toContain('.bl-chat-pane { --bloom-surface: var(--bl-panel-fill);');
    // The card panel publishes it the same way.
    expect(sheet).toMatch(
      /\.bl-card-panel \{ --bl-card-radius: var\(--bl-panel-radius\); background: var\(--bl-panel-body\);[^}]*--bloom-surface: var\(--bl-panel-fill\);/,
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
    expect(toolbarDockRules()).toContain('.bl-dock-mark{display:block;');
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
      '.bl-screen-bottom-toolbar{--bl-reading-transition:72px;--bl-edge-fade:linear-gradient(to top, color-mix(in srgb, var(--bloom-surface,var(--background))',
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

describe('with scroll timelines, the first mark of each screen is its timeline', () => {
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
    expect(root.querySelector('[data-docked]')).toBeNull();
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
    expect(file('dock.ts')).not.toMatch(/deck|card-panel|chat-pane|navigation-screens/i);
  });

  it('names one mark per screen: a second pinned row takes none, and takes the name when the first goes', async () => {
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

describe('without scroll timelines, the observer sets the state, from the scroller of the row', () => {
  beforeEach(() => timelines(false));

  it('observes the mark with the line where the row holds, and docks the row once the mark has gone up past it', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const { root, mark, dispose } = await screen(host);
    expect(mark.style.getPropertyValue('view-timeline-name')).toBe('');
    expect(live()).toHaveLength(1);
    expect(live()[0]!.targets).toEqual([mark]);
    // The root's top edge is moved down to where the row holds plus the lead (the fake DOM has no layout: the row holds at 0 here).
    expect(live()[0]!.options?.rootMargin).toBe(`-${TOOLBAR_DOCK_FALLBACK_LEAD}px 0px 0px 0px`);
    // The document scrolls here: the window is the root.
    expect(live()[0]!.options?.root).toBeNull();
    const row = mark.parentElement as HTMLElement;
    // The mark is in the flow before the row, so it is below the line until the row is reached, and above it from then on.
    live()[0]!.say(true);
    expect(row.hasAttribute('data-docked')).toBe(false);
    live()[0]!.say(false, true);
    expect(row.hasAttribute('data-docked')).toBe(true);
    expect(root.querySelector(':scope > .bl-top-toolbar-viewport [data-docked]')).toBe(row);
    live()[0]!.say(true);
    expect(row.hasAttribute('data-docked')).toBe(false);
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
    const { mark, dispose } = await screen(host);
    const row = mark.parentElement as HTMLElement;
    live()[0]!.say(false, true);
    mark.remove();
    expect(live()).toHaveLength(0);
    expect(row.hasAttribute('data-docked')).toBe(false);
    dispose();
  });

  it('is not docked, and nothing throws, where there is no observer either', async () => {
    delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    const host = document.createElement('div');
    document.body.append(host);
    const { root, dispose } = await screen(host);
    expect(root.querySelector('[data-docked]')).toBeNull();
    expect(root.querySelector('.bl-vlist-row[data-pinned]')).not.toBeNull();
    dispose();
  });
});

describe('a bar that is opaque already', () => {
  it('is left as it is: the rules do not name it', () => {
    const bar = m$presentation(TopToolbar('Bar'), 'bar') as HTMLElement;
    expect(bar.dataset.presentation).toBe('bar');
    expect(toolbarDockRules()).toContain('[data-presentation="bar"]');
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

  it('a screen whose pinned row is its first (Home, Explore, Search: the tab strip) has a timeline too, and it is docked at rest: the strip rests at the toolbar foot', async () => {
    const home = await mountIn(() => withToolbar(list(['strip', 'post', 'post'], [0])) as never);
    expect(screensOf(home.host).map((s) => s.hasAttribute('data-dock'))).toEqual([true]);
    // At rest the row is at the toolbar's foot (distance 0): the original's progress is 1 there as well. A row far below is not docked; the lead is the ramp.
    expect(dockProgress(0)).toBe(1);
    expect(dockProgress(-300)).toBe(1);
    expect(dockProgress(TOOLBAR_DOCK_LEAD)).toBe(0);
    expect(dockProgress(300)).toBe(0);
    expect(dockProgress(TOOLBAR_DOCK_LEAD / 2)).toBeCloseTo(0.5, 5);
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

  it("without scroll timelines no screen says it has one (the observer's state is on the row)", async () => {
    timelines(false);
    const screen = await mountIn(() => withToolbar(list(['tabs', 'a'], [0])) as never);
    expect(screen.host.querySelector('[data-dock]')).toBeNull();
    expect(live()).toHaveLength(1);
    screen.dispose();
  });
});
