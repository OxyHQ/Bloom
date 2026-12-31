/** @jest-environment jsdom */
// The welcome deck (`SuggestionStack`) is laid out by its own part of the stylesheet (`/*needs:bl-suggestion-deck*/`): its list is a grid whose items
// all start on the first row, so a card rides the one before it and the scroll timeline fans them open. SuggestionList once took the deck's
// `bl-suggestion-list` for its own panel: a page with the deck kept SuggestionList's part, whose later `display: flex` and `overflow-y: auto` won
// over the deck's grid, and Alia's welcome drew its cards one under the other, clipped, with the room of every unfolded card left under the
// stack. The ambient field under the welcome stays on the foot of the host while the cards scroll over it. The last card rests above the composer
// at the end of the scroll, from the content's bottom inset the host derives (the composer's height, the frame's gap, the room held over a tab bar),
// and on a wide window the docked shell holds no room for the tab bar it does not draw. jsdom draws no CSS, so these read the shipped stylesheet
// through the cascade resolver (`cascade.ts`).

import { AmbientField, SuggestionList, SuggestionStack, m$underlay, mount } from '../index';
import { STYLESHEET } from '../styles.generated';
import { parseSheet, resolve, type Env } from './cascade';

/** A browser with scroll timelines and subgrid (every `@supports` the deck asks for) and no media query of note. */
const browser: Env = { supports: () => true, media: () => false };

const CARDS = [
  { id: 'a', icon: 'A', title: 'First', body: 'one', actionLabel: 'Go' },
  { id: 'b', icon: 'B', title: 'Second', body: 'two', actionLabel: 'Go on' },
  { id: 'c', icon: 'C', title: 'Third', body: 'three', actionLabel: 'Open' },
  { id: 'd', icon: 'D', title: 'Fourth', body: 'four', actionLabel: 'See' },
];

function deck(): HTMLElement {
  const h = document.createElement('div');
  document.body.appendChild(h);
  mount(
    (() =>
      SuggestionStack(CARDS, { greeting: 'Hey, night owl', onSelect: () => undefined })) as never,
    h,
  );
  return h.querySelector('.bl-suggestion-deck') as HTMLElement;
}

/** Each `/*needs:a,b*\/ … /*end*\/` part of the stylesheet: the class names (and values) a bundle must name for a page to keep it. */
function parts(): { needs: string[]; css: string }[] {
  const out: { needs: string[]; css: string }[] = [];
  for (const m of STYLESHEET.matchAll(/\/\*needs:([^*]+)\*\/([\s\S]*?)\/\*end\*\//g))
    out.push({ needs: m[1].split(',').map((n) => n.trim()), css: m[2] });
  return out;
}

describe('the welcome deck stylesheet', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it("names no other node's part: a class the deck builds pulls in only the deck's own rules", () => {
    const root = deck();
    const classes = new Set<string>();
    for (const e of [root, ...root.querySelectorAll('*')])
      for (const c of e.classList) classes.add(c);
    // `bl-scroll` is every scroll region's (the toolbars' chrome looks for it), not a node's part; `bl-button` is a card's action, Bloom's
    // one Button (ADR 0015), whose parts any page with a Button keeps.
    const own = new Set(['bl-suggestion-deck', 'bl-scroll', 'bl-button']);
    const borrowed = parts()
      .filter((p) => !p.needs.some((n) => own.has(n)))
      .flatMap((p) => p.needs.filter((n) => classes.has(n)));
    expect(borrowed).toEqual([]);
  });

  it("keeps SuggestionList's panel off the deck's list, even on a page that draws both", () => {
    const root = deck();
    const h = document.createElement('div');
    document.body.appendChild(h);
    mount((() => SuggestionList('mention', [{ id: 'x', label: 'Ana' }] as never)) as never, h);
    const panel = h.firstElementChild as HTMLElement;
    const list = root.querySelector('.bl-suggestion-list') as HTMLElement;
    expect(panel.classList.contains('bl-suggestion-list')).toBe(false);
    const sheet = parseSheet(STYLESHEET, browser);
    expect(resolve(sheet, panel, 'overflow-y')).toBe('auto');
    expect(resolve(sheet, list, 'overflow-y')).toBeUndefined();
    expect(resolve(sheet, list, 'background')).toBeUndefined();
  });

  it('stacks every card from the first row of one grid, the scroll timeline fanning them open', () => {
    const root = deck();
    const sheet = parseSheet(STYLESHEET, browser);
    const list = root.querySelector('.bl-suggestion-list') as HTMLElement;
    expect(resolve(sheet, list, 'display')).toBe('grid');
    expect(resolve(sheet, list, 'padding')).toBeUndefined();
    const items = [...list.querySelectorAll<HTMLElement>(':scope > .bl-suggestion-item')];
    expect(items).toHaveLength(CARDS.length);
    items.forEach((item, index) => {
      // Every item spans from the first row through its own, its card in the last: folded, each card rides the edge of the one before it.
      expect(resolve(sheet, item, 'grid-row')).toBe('1 / var(--deck-row-end)');
      expect(item.style.getPropertyValue('--deck-row-end')).toBe(String(index + 2));
      expect(resolve(sheet, item, 'grid-template-rows')).toBe('subgrid');
      expect(resolve(sheet, item, 'animation-timeline')).toBe('--bloom-deck');
      const card = item.querySelector(':scope > .bl-suggestion-card') as HTMLElement;
      expect(resolve(sheet, card, 'grid-row')).toBe('-2 / -1');
    });
  });

  it("keeps the ambient field under it on the foot of what scrolls it, by the compositor's sticky, while the cards scroll over", () => {
    // Alia's welcome: the deck over `.underlay(AmbientField)`, in the window, a sheet's body or a bounded pane alike.
    const h = document.createElement('div');
    document.body.appendChild(h);
    mount(
      (() =>
        m$underlay(
          SuggestionStack(CARDS, { greeting: 'Hey, night owl', onSelect: () => undefined }),
          AmbientField({ intensity: 1 }),
        )) as never,
      h,
    );
    const sheet = parseSheet(STYLESHEET, browser);
    const underlaid = h.querySelector('.bl-underlaid') as HTMLElement;
    const layer = underlaid.firstElementChild as HTMLElement;
    expect(layer.classList.contains('bl-underlay')).toBe(true);
    expect(layer.querySelector('.bl-ambient')).not.toBeNull();
    expect(layer.nextElementSibling?.classList.contains('bl-suggestion-deck')).toBe(true);
    // The window's height, stuck to the scroller's foot: never stretched over the whole scroll. A top inset would win over the foot's for a layer
    // taller than a sheet's body, so there is none, and the top margin takes back its height so that the layer may rise above the page's box
    // (the sticky box keeps its margin box in its containing block): a sheet's body, shorter than the window, clips its top, not its foot.
    expect(resolve(sheet, layer, 'position')).toBe('sticky');
    expect(resolve(sheet, layer, 'bottom')).toBe('0');
    expect(resolve(sheet, layer, 'top')).toBeUndefined();
    expect(resolve(sheet, layer, 'align-self')).toBe('end');
    expect(resolve(sheet, layer, 'height')).toBe('100dvh');
    expect(resolve(sheet, layer, 'margin-top')).toBe('-100dvh');
    expect(resolve(sheet, layer, 'pointer-events')).toBe('none');
    // The page keeps the window's height it had while the layer claimed it, less the chrome round it (the toolbars' rooms and the tab bar's).
    expect(resolve(sheet, underlaid, 'height', 'before')).toBe(
      'calc(100dvh - var(--bl-underlay-top, 0px) - var(--bl-chrome-bottom, 0px) - var(--bl-tab-bar, 0px))',
    );
    expect(resolve(sheet, underlaid, 'grid-area', 'before')).toBe('1 / 1');
  });

  it("rests its last card above the composer at the end: the stage reaches past it by the content's bottom inset, which the host derives", () => {
    // Gemies' first tab: the deck in a screen whose bottom toolbar is the composer, in tabs over a bare tab bar.
    const tabs = document.createElement('div');
    tabs.className = 'bl-navigation-tabs bl-tabs-bare';
    const screen = document.createElement('div');
    screen.className = 'bl-bottom-toolbar-screen';
    tabs.appendChild(screen);
    document.body.appendChild(tabs);
    mount(
      (() =>
        SuggestionStack(CARDS, { greeting: 'Hey, night owl', onSelect: () => undefined })) as never,
      screen,
    );
    const root = screen.querySelector('.bl-suggestion-deck') as HTMLElement;
    const stage = root.querySelector('.bl-suggestion-stage') as HTMLElement;
    const sheet = parseSheet(STYLESHEET, browser);
    // The snap rests the stage covers end where its end, the column's gap and the inset below it meet the scroller's foot.
    expect(resolve(sheet, stage, 'scroll-margin-block')).toBe(
      'calc(var(--deck-header, 0px) + 28px) calc(24px + var(--deck-foot, 0px))',
    );
    // The inset is the host's: the screen's chrome at its foot (the composer's height its toolbar publishes, the frame's gap) and the room the
    // composer holds over the tab bar. The deck measures nothing.
    expect(resolve(sheet, root, '--deck-foot')).toBe(
      'calc(var(--bl-chrome-bottom, 0px) + var(--bl-tab-bar, 0px))',
    );
    expect(resolve(sheet, root, '--bl-chrome-bottom')).toBe(
      'calc(var(--bl-frame-bottom, 0px) + var(--bl-reading-bottom, 0px))',
    );
    expect(resolve(sheet, root, '--bl-tab-bar')).toMatch(/^calc\(86\.2px/);
  });

  it('gives the ambient field the same inset under the page, so at the end it still reaches the foot of what is in sight', () => {
    const h = document.createElement('div');
    document.body.appendChild(h);
    mount(
      (() =>
        m$underlay(
          SuggestionStack(CARDS, { greeting: 'Hey, night owl', onSelect: () => undefined }),
          AmbientField({ intensity: 1 }),
        )) as never,
      h,
    );
    const sheet = parseSheet(STYLESHEET, browser);
    const layer = h.querySelector('.bl-underlay') as HTMLElement;
    expect(resolve(sheet, layer, 'margin-bottom')).toBe(
      'calc(0px - var(--bl-chrome-bottom, 0px) - var(--bl-tab-bar, 0px))',
    );
  });

  it('holds no room over a tab bar the host does not draw: a docked shell on a wide window, or a sheet', () => {
    const shell = document.createElement('div');
    shell.className = 'bl-chat-shell';
    const tabs = document.createElement('div');
    tabs.className = 'bl-navigation-tabs bl-tabs-bare';
    shell.appendChild(tabs);
    const loose = document.createElement('div');
    loose.className = 'bl-navigation-tabs bl-tabs-bare';
    const sheetRoot = document.createElement('div');
    sheetRoot.className = 'bl-sheet-root';
    document.body.append(shell, loose, sheetRoot);
    const narrow = parseSheet(STYLESHEET, browser);
    const wide = parseSheet(STYLESHEET, { ...browser, media: (q) => /min-width:\s*768px/.test(q) });
    // A phone: the composer holds over the bare bar.
    expect(resolve(narrow, tabs, '--bl-tab-bar')).toMatch(/^calc\(86\.2px/);
    expect(resolve(wide, tabs, '--bl-tab-bar')).toMatch(/^calc\(86\.2px/);
    shell.toggleAttribute('data-sidebar-docked', true);
    // Docked, the shell hides the bar: bare or not it takes no room, and the composer stands at the panel's foot.
    expect(resolve(wide, tabs, '--bl-tab-bar')).toBe('0px');
    // Tabs outside a docked shell keep the bar they draw.
    expect(resolve(wide, loose, '--bl-tab-bar')).toMatch(/^calc\(86\.2px/);
    expect(resolve(narrow, sheetRoot, '--bl-tab-bar')).toBe('0px');
  });
});
