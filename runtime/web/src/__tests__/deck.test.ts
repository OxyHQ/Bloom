/** @jest-environment jsdom */
// A Deck whose first panel is the shell's main screen (`AppShell(deck:)`): that panel is fixed, so a grip moves only the saved columns, and the page's stack owns the
// address bar while the columns' histories stay apart from it (`docs/adr/0009-deck.md`, `docs/panel-navigation.md`).

import {
  DeckHandle,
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
  it('is ready two frames later, and only then does a panel that comes grow from nothing (the sheet scopes @starting-style to a ready row)', async () => {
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
      await new Promise((resolve) => setTimeout(resolve, 30));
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
