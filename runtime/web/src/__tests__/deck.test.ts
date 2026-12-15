/** @jest-environment jsdom */
// A Deck whose first panel is the shell's main screen (`AppShell(deck:)`): that panel is fixed, so a grip moves only the saved columns, and the page's stack owns the
// address bar while the columns' histories stay apart from it (`docs/adr/0009-deck.md`, `docs/panel-navigation.md`).

import {
  DeckHandle,
  DeckPart,
  DeckPartSeparator,
  DeckPanel,
  DeckRow,
  installRoutes,
  m$onMove,
  m$panelGrow,
  m$panelId,
  m$panelWidth,
  m$resizeRange,
  mount,
  Text,
  VStack,
} from '../index';
import {
  navigationBack,
  navigationPanel,
  navigationPush,
  navigationRoot,
  type PanelOptions,
} from '../navigator';
import { resetScrollPlaces } from '../scroll-restoration';
import { traversed } from './traversal';

/** The text of what is in sight: a screen the stack keeps covered, or a tab kept out of sight (`hidden`), is not. */
const inSight = (node: Element | null | undefined): string => {
  if (!node) return '';
  const copy = node.cloneNode(true) as Element;
  for (const covered of copy.querySelectorAll('[hidden]')) covered.remove();
  return copy.textContent ?? '';
};

const table = {
  root: 'home',
  routes: { home: [], c: [{ label: 'id', type: 'String' }] },
  tabs: [],
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const screen = (route: { kind: string; [label: string]: unknown }) =>
  VStack(Text(`${route.kind}:${String(route.id ?? '')}|`));

const panel = (o: PanelOptions, content: () => never) =>
  navigationPanel(
    o.id,
    o.active,
    o.source,
    o.state,
    o.onChange,
    o.openPanel,
    o.scroll,
    o.onScroll,
    content,
  );

const stacks = () => [...document.querySelectorAll<HTMLElement>('.bl-navigation-stack')];
const front = (stack: number) =>
  /^([^|]*)\|/.exec(inSight(stacks()[stack]!.querySelector('.bl-navigation-screens')))?.[1];
const touch = (target: Element) =>
  target.dispatchEvent(new Event('pointerdown', { bubbles: true }));

// jsdom has no `CSS.escape`, which the grip uses to find itself again after a move.
(globalThis as { CSS?: unknown }).CSS ??= { escape: (value: string) => value };

beforeEach(() => {
  resetScrollPlaces();
  installRoutes(table, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  sessionStorage.clear();
});

/** A panel as `Deck.bloom` makes one: its id, its width, whether it takes its share of the room that is left. */
const column = (id: string, grows: boolean, ...children: HTMLElement[]) => {
  const e = m$panelId(DeckPanel(...children), id);
  m$panelWidth(e, 390);
  m$resizeRange(e, 300, 620);
  m$panelGrow(e, grows);
  return e;
};

describe('a row that is drawn', () => {
  it('is ready two frames later, and only then does a panel that comes grow from nothing (`presence` waits for a ready row)', async () => {
    const dispose = mount(() => DeckRow(column('main', false), column('a', true)), document.body);
    try {
      const row = document.querySelector('.bl-deck-row')!;
      expect(row.hasAttribute('data-deck-ready')).toBe(false);
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(row.hasAttribute('data-deck-ready')).toBe(true);
    } finally {
      dispose();
    }
  });
});

describe('a fixed first panel (panelGrow(false))', () => {
  it('is marked fixed, the columns are not', () => {
    const dispose = mount(
      () => DeckRow(column('main', false), column('a', true), column('b', true)),
      document.body,
    );
    try {
      const marks = [...document.querySelectorAll<HTMLElement>('.bl-deck-panel')].map((p) => [
        p.dataset.deckId,
        p.hasAttribute('data-deck-fixed'),
      ]);
      expect(marks).toEqual([
        ['main', true],
        ['a', false],
        ['b', false],
      ]);
    } finally {
      dispose();
    }
  });

  it('is never moved by a grip, and the places a grip counts leave it out', () => {
    const moves: Record<string, number[]> = { a: [], b: [] };
    const grip = (id: 'a' | 'b') => {
      const g = m$panelId(DeckHandle(), id);
      m$onMove(g, (index: number) => moves[id]!.push(index));
      return g;
    };
    const dispose = mount(
      () =>
        DeckRow(column('main', false), column('a', true, grip('a')), column('b', true, grip('b'))),
      document.body,
    );
    try {
      const key = (id: string, name: string) =>
        document
          .querySelector<HTMLElement>(`.bl-deck-handle[data-deck-handle="${id}"]`)!
          .dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
      // `a` is the first of the columns: Left has nowhere to go (the main panel is not a place), Right is the second place (index 1), not the third.
      key('a', 'ArrowLeft');
      expect(moves.a).toEqual([]);
      key('a', 'ArrowRight');
      expect(moves.a).toEqual([1]);
      // `b` is the last: Home is the first of the columns (0).
      key('b', 'Home');
      expect(moves.b).toEqual([0]);
    } finally {
      dispose();
    }
  });
});

describe('the page stack owns the address bar while the columns never do', () => {
  /** The main panel's page stack (no panel of its own), and two columns that give the address up (`active: false`). */
  function deck() {
    return mount(
      () =>
        DeckRow(
          column('main', false, VStack(navigationRoot([], [], undefined, screen)) as HTMLElement),
          column(
            'a',
            true,
            panel({ id: 'a', active: () => false, source: '/' }, () =>
              navigationRoot([], [], undefined, screen),
            ) as HTMLElement,
          ),
          column(
            'b',
            true,
            panel({ id: 'b', active: () => false, source: '/' }, () =>
              navigationRoot([], [], undefined, screen),
            ) as HTMLElement,
          ),
        ),
      document.body,
    );
  }

  it('is one page stack and one stack for each column, none hidden beside another', async () => {
    const dispose = deck();
    try {
      await settle();
      expect(stacks().map((s) => s.getAttribute('data-navigation'))).toEqual([
        'page',
        'panel:a',
        'panel:b',
      ]);
    } finally {
      dispose();
    }
  });

  it('a press outside every stack (the sidebar) goes to the page stack, even right after a column was used', async () => {
    const dispose = deck();
    try {
      await settle();
      touch(stacks()[1]!);
      navigationPush({ kind: 'c', id: 'in-column' });
      await settle();
      // A column's own push: that column alone, and the address is untouched.
      expect([front(0), front(1), front(2)]).toEqual(['home:', 'c:in-column', 'home:']);
      expect(location.pathname).toBe('/');
      // The sidebar is outside every stack: the press reaches the page stack, not the column last used.
      touch(document.body);
      navigationPush({ kind: 'c', id: 'from-sidebar' });
      await settle();
      expect([front(0), front(1), front(2)]).toEqual(['c:from-sidebar', 'c:in-column', 'home:']);
      expect(location.pathname).toBe('/c/from-sidebar');
    } finally {
      dispose();
    }
  });

  it('the browser Back and Forward move the page stack, never a column', async () => {
    const dispose = deck();
    try {
      await settle();
      touch(stacks()[2]!);
      navigationPush({ kind: 'c', id: 'col' });
      touch(document.body);
      navigationPush({ kind: 'c', id: 'one' });
      navigationPush({ kind: 'c', id: 'two' });
      await settle();
      expect(location.pathname).toBe('/c/two');
      history.back();
      // The browser's Back lands in a later task, with its `popstate`.
      await traversed();
      expect([front(0), front(2)]).toEqual(['c:one', 'c:col']);
      expect(location.pathname).toBe('/c/one');
      // Back of a bare call after touching a column goes back in that column alone.
      touch(stacks()[2]!);
      navigationBack();
      await settle();
      expect([front(0), front(2)]).toEqual(['c:one', 'home:']);
      expect(location.pathname).toBe('/c/one');
    } finally {
      dispose();
    }
  });
});

describe("an engagement panel's handle (DeckPartSeparator)", () => {
  /** A geometry jsdom does not lay out: the box's height, and what it holds beyond it (its scroll height). */
  const box = (e: HTMLElement, height: number, scrollHeight = height) => {
    e.getBoundingClientRect = () =>
      ({
        height,
        width: 390,
        top: 0,
        left: 0,
        bottom: height,
        right: 390,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    Object.defineProperty(e, 'clientHeight', { configurable: true, get: () => height });
    Object.defineProperty(e, 'scrollHeight', { configurable: true, get: () => scrollHeight });
  };
  const pointer = (type: string, clientY: number) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { button: 0, isPrimary: true, pointerId: 1, clientY });
    return event;
  };

  it("lifts the card above an engagement panel whose card is the scroller of its screen (its content is the card's own overflow)", () => {
    // The document-scroll design: the card (`.bl-deck-part`) scrolls its screen and the lists in it are in its flow, so no inner scroller holds anything
    // beyond its box. The engagement panel holds 975 more than its 488: the card over it may give it all of that, down to its own least (224).
    const own = DeckPart(Text('the panel'));
    const separator = DeckPartSeparator();
    const engagement = DeckPart(Text('replies'));
    engagement.dataset.transient = '';
    own.style.minHeight = '224px';
    engagement.style.minHeight = '128px';
    const dispose = mount(() => DeckPanel(own, separator, engagement), document.body);
    try {
      box(own, 488);
      box(engagement, 488, 1463);
      const heights: [number, number][] = [];
      (separator.$own!.onResizePair as (f: (a: number, b: number) => void) => void)((a, b) =>
        heights.push([a, b]),
      );
      separator.dispatchEvent(pointer('pointerdown', 500));
      separator.dispatchEvent(pointer('pointermove', 380));
      expect(separator.getAttribute('aria-valuenow')).toBe('368');
      expect(separator.getAttribute('aria-valuemin')).toBe('224');
      expect(Number(own.style.getPropertyValue('--bl-part-w'))).toBeCloseTo((2 * 368) / 976);
      expect(Number(engagement.style.getPropertyValue('--bl-part-w'))).toBeCloseTo((2 * 608) / 976);
      separator.dispatchEvent(pointer('pointerup', 380));
      expect(heights).toHaveLength(1);
    } finally {
      dispose();
    }
  });

  it('never takes an engagement panel taller than its content', () => {
    const own = DeckPart(Text('the panel'));
    const separator = DeckPartSeparator();
    const engagement = DeckPart(Text('two replies'));
    engagement.dataset.transient = '';
    own.style.minHeight = '224px';
    engagement.style.minHeight = '128px';
    const dispose = mount(() => DeckPanel(own, separator, engagement), document.body);
    try {
      box(own, 488);
      box(engagement, 488, 538);
      separator.dispatchEvent(pointer('pointerdown', 500));
      separator.dispatchEvent(pointer('pointermove', 100));
      // 50 beyond its box: the card over it gives up 50, no more.
      expect(separator.getAttribute('aria-valuenow')).toBe('438');
      separator.dispatchEvent(pointer('pointerup', 100));
    } finally {
      dispose();
    }
  });
});

test('intrinsic sizing and flex layout use the same column width as data loads', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  expect(css).toMatch(
    /\.bl-deck-panel \{[^}]*inline-size: var\(--bl-pw, 390px\);[^}]*flex: var\(--bl-pgrow, 0\) 0 var\(--bl-pw, 390px\);/,
  );
  expect(css).toMatch(
    /inline-size: var\(--bl-expanded-width\);\s*flex-basis: var\(--bl-expanded-width\);/,
  );
});
