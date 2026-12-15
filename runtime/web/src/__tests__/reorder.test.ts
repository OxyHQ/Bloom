/** @jest-environment jsdom */
// A list whose order changes (Deck's columns, a sortable row): the rows are moved, never drawn again; only the rows out of order move, in place where
// the DOM can (`moveBefore`), keeping their scroll where it cannot; a drag shows the order and commits it once, when it lands; a key commits at once.

import {
  $each,
  $signal,
  DeckHandle,
  DeckPanel,
  DeckRow,
  DeckSeparator,
  m$onMove,
  m$panelGrow,
  m$panelId,
  m$panelWidth,
  mount,
  Text,
  VStack,
} from '../index';
import { revealDeckPanel } from '../panel-layout';
import { dragToReorder, moveToReorder, reorderPreview, type ReorderList } from '../reorder';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

// jsdom has no `CSS.escape`, which the grip uses to find itself again after a move.
(globalThis as { CSS?: unknown }).CSS ??= { escape: (value: string) => value };

beforeEach(() => {
  document.body.innerHTML = '';
});

/** A list of rows keyed by their id, each row a box that says which it is. */
function rows(initial: string[]) {
  const [ids, setIds] = $signal(initial);
  const built: string[] = [];
  const dispose = mount(
    () =>
      VStack(
        $each(
          ids,
          (id) => {
            built.push(id());
            const e = Text(id()) as HTMLElement;
            e.dataset.row = id();
            return e;
          },
          (id) => id(),
        ) as never,
      ),
    document.body,
  );
  const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-row]')];
  return { setIds, built, dispose, drawn };
}

/** Records the DOM's moves: what was moved in place, and what was taken out and put back. */
function watchMoves() {
  const moves: string[] = [];
  const inserts: string[] = [];
  const insert = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, child: Node | null) {
    if (node instanceof HTMLElement && node.isConnected && node.dataset.row)
      inserts.push(node.dataset.row);
    return insert.call(this, node, child) as T;
  };
  const proto = Element.prototype as unknown as { moveBefore?: unknown };
  const had = 'moveBefore' in proto;
  const restore = () => {
    Node.prototype.insertBefore = insert;
    if (!had) delete proto.moveBefore;
  };
  return {
    moves,
    inserts,
    restore,
    /** Gives the document a state-preserving move (jsdom has none): it moves the node as `insertBefore` does and records it. */
    withMoveBefore() {
      proto.moveBefore = function (this: Node, node: Node, child: Node | null) {
        if (node instanceof HTMLElement && node.dataset.row) moves.push(node.dataset.row);
        insert.call(this, node, child);
      };
    },
  };
}

describe('a keyed list given a new order', () => {
  it('keeps every row (nothing is built again) and moves only the one that changed place', async () => {
    const list = rows(['a', 'b', 'c', 'd']);
    const before = list.drawn();
    const spy = watchMoves();
    try {
      list.setIds(['b', 'c', 'd', 'a']);
      await settle();
      expect(list.drawn().map((e) => e.dataset.row)).toEqual(['b', 'c', 'd', 'a']);
      // The same elements, and no row built again.
      expect(list.drawn()).toEqual([before[1], before[2], before[3], before[0]]);
      expect(list.built).toEqual(['a', 'b', 'c', 'd']);
      // `a` to the end is one move (the others were already in order), not three.
      expect(spy.inserts).toEqual(['a']);
    } finally {
      spy.restore();
      list.dispose();
    }
  });

  it('moves a row in place where the DOM can (moveBefore), never taking it out of the document', async () => {
    const list = rows(['a', 'b', 'c']);
    const spy = watchMoves();
    spy.withMoveBefore();
    try {
      list.setIds(['c', 'a', 'b']);
      await settle();
      expect(list.drawn().map((e) => e.dataset.row)).toEqual(['c', 'a', 'b']);
      expect(spy.moves).toEqual(['c']);
      expect(spy.inserts).toEqual([]);
    } finally {
      spy.restore();
      list.dispose();
    }
  });

  it('puts back where its scrollers were when it has to be taken out and put back', async () => {
    const list = rows(['a', 'b']);
    const spy = watchMoves();
    try {
      const b = list.drawn()[1]!;
      // jsdom keeps a scroll position on a detached node; a browser does not: the move here forgets it, as a browser's would.
      let top = 240;
      Object.defineProperty(b, 'scrollTop', {
        configurable: true,
        get: () => top,
        set: (v: number) => {
          top = v;
        },
      });
      const insert = Node.prototype.insertBefore;
      Node.prototype.insertBefore = function <T extends Node>(
        this: Node,
        node: T,
        child: Node | null,
      ) {
        if (node.isSameNode(b)) top = 0;
        return insert.call(this, node, child) as T;
      };
      list.setIds(['b', 'a']);
      await settle();
      Node.prototype.insertBefore = insert;
      expect(list.drawn().map((e) => e.dataset.row)).toEqual(['b', 'a']);
      expect(b.scrollTop).toBe(240);
    } finally {
      spy.restore();
      list.dispose();
    }
  });

  it('connects new rows in the order of the list', async () => {
    const list = rows([]);
    try {
      list.setIds(['a', 'b', 'c']);
      await settle();
      expect(list.built).toEqual(['a', 'b', 'c']);
      expect(list.drawn().map((e) => e.dataset.row)).toEqual(['a', 'b', 'c']);
      list.setIds(['c', 'x', 'a', 'y', 'b']);
      await settle();
      expect(list.drawn().map((e) => e.dataset.row)).toEqual(['c', 'x', 'a', 'y', 'b']);
      expect(list.built).toEqual(['a', 'b', 'c', 'x', 'y']);
    } finally {
      list.dispose();
    }
  });
});

describe('reorderPreview', () => {
  // Three items 100 long, 8 apart.
  const spans = [
    { start: 0, size: 100 },
    { start: 108, size: 100 },
    { start: 216, size: 100 },
  ];

  it('keeps the item in its place until its centre is nearer another slot', () => {
    expect(reorderPreview(spans, 0, 40)).toEqual({ target: 0, shifts: [40, 0, 0], landing: 0 });
  });

  it('chooses the nearest actual slot across mixed widths, mirrored in RTL', () => {
    const mixed = [
      { start: 0, size: 620 },
      { start: 628, size: 300 },
      { start: 936, size: 390 },
    ];
    // The middle slot is 308 away, even though the columns' original centres are 468 apart.
    expect(reorderPreview(mixed, 0, 164)).toEqual({
      target: 1,
      landing: 308,
      shifts: [164, -628, 0],
    });
    expect(reorderPreview(mixed, 1, -280)).toEqual({ target: 1, landing: 0, shifts: [0, -280, 0] });
    const rtl = mixed.map(({ start, size }) => ({ start: 1326 - start - size, size }));
    expect(reorderPreview(rtl, 0, -164)).toEqual({
      target: 1,
      landing: -308,
      shifts: [-164, 628, 0],
    });
    expect(reorderPreview(rtl, 2, 924)).toEqual({
      target: 0,
      landing: 936,
      shifts: [-398, -398, 924],
    });
  });

  it('makes way: the items it passed move back by its size and the gap, once', () => {
    expect(reorderPreview(spans, 0, 120)).toEqual({
      target: 1,
      shifts: [120, -108, 0],
      landing: 108,
    });
    expect(reorderPreview(spans, 0, 230)).toEqual({
      target: 2,
      shifts: [230, -108, -108],
      landing: 216,
    });
    expect(reorderPreview(spans, 2, -230)).toEqual({
      target: 0,
      shifts: [108, 108, -230],
      landing: -216,
    });
  });
});

/** A row of three items laid out 100 wide, 8 apart (jsdom lays nothing out). */
function list3() {
  const host = document.createElement('div');
  const items = ['a', 'b', 'c'].map((id, i) => {
    const e = document.createElement('div');
    e.dataset.id = id;
    e.getBoundingClientRect = () =>
      ({
        left: i * 108,
        top: 0,
        width: 100,
        height: 50,
        right: i * 108 + 100,
        bottom: 50,
        x: i * 108,
        y: 0,
      }) as DOMRect;
    host.appendChild(e);
    return e;
  });
  document.body.appendChild(host);
  const commits: [string, number][] = [];
  const list: ReorderList = {
    host,
    axis: 'x',
    items: () => [...host.children] as HTMLElement[],
    commit: (item, to) => commits.push([item.dataset.id!, to]),
  };
  return { host, items, list, commits };
}

const pointer = (type: string, clientX: number) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { button: 0, isPrimary: true, pointerId: 1, clientX, clientY: 10 });
  return event as PointerEvent;
};

// Hold a motion until the test releases it. The gesture cannot assume every column arrives at once.
function holdMotion(element: HTMLElement) {
  let finish!: () => void;
  const finished = new Promise<void>((done) => {
    finish = done;
  });
  element.animate = jest.fn(() => ({ cancel: finish, finished }) as unknown as Animation);
  return finish;
}

describe('a drag', () => {
  it('shows the order while it moves and commits it once, when it lands', async () => {
    const { host, items, list, commits } = list3();
    const handle = items[0]!;
    expect(dragToReorder(list, items[0]!, handle, pointer('pointerdown', 50))).toBe(true);
    expect(host.hasAttribute('data-reordering')).toBe(true);
    for (const x of [80, 120, 170, 200]) handle.dispatchEvent(pointer('pointermove', x));
    // It follows the pointer; the item it passed made way. Nothing is committed while it moves.
    expect(items[0]!.style.transform).toBe('translateX(150px)');
    expect(items[1]!.style.transform).toBe('translateX(-108px)');
    expect(items[2]!.style.transform).toBe('');
    expect(commits).toEqual([]);
    handle.dispatchEvent(pointer('pointerup', 200));
    expect(commits).toEqual([['a', 1]]);
    // The list lays the items out again (the state draws the new order): no transform is left.
    expect(items.map((i) => i.style.transform)).toEqual(['', '', '']);
    await frame();
    await frame();
    expect(host.hasAttribute('data-reordering')).toBe(false);
  });

  it('scrolls at the edge only while moving and freezes the chosen slot on release', async () => {
    const { list, items, commits } = list3();
    const handle = items[0]!;
    const page = document.documentElement;
    const scroll = page.scrollBy;
    const original = page.scrollLeft;
    const finish = holdMotion(handle);
    page.scrollBy = jest.fn((opts: ScrollToOptions) => {
      page.scrollLeft += opts.left ?? 0;
    }) as typeof page.scrollBy;
    list.bounds = () => ({ start: 0, end: 185 });
    try {
      dragToReorder(list, handle, handle, pointer('pointerdown', 50));
      handle.dispatchEvent(pointer('pointermove', 173));
      await frame();
      const released = page.scrollLeft;
      expect(released).toBeGreaterThan(original);
      handle.dispatchEvent(pointer('pointerup', 173));
      await frame();
      await frame();
      expect(page.scrollLeft).toBe(released);
      expect(commits).toEqual([]);
      finish();
      await settle();
      expect(commits).toEqual([['a', 1]]);
    } finally {
      finish();
      page.scrollBy = scroll;
      page.scrollLeft = original;
    }
  });

  it('keeps the final preview until slower neighbours arrive, without replacing width transitions', async () => {
    const { list, items, commits } = list3();
    const handle = items[0]!;
    const next = items[1]!;
    next.style.transition = 'flex-basis 380ms ease';
    const finish = holdMotion(next);
    dragToReorder(list, handle, handle, pointer('pointerdown', 50));
    handle.dispatchEvent(pointer('pointermove', 158));
    handle.dispatchEvent(pointer('pointerup', 158));
    expect(commits).toEqual([]);
    expect(next.style.transition).toBe('flex-basis 380ms ease');
    expect(next.style.transform).toBe('translateX(-108px)');
    expect(next.animate).toHaveBeenCalledTimes(1);
    expect(moveToReorder(list, next, 0)).toBe(false);
    expect(dragToReorder(list, next, next, pointer('pointerdown', 50))).toBe(false);
    finish();
    await settle();
    expect(commits).toEqual([['a', 1]]);
    expect(next.style.transition).toBe('flex-basis 380ms ease');
    expect(next.style.transform).toBe('');
  });

  it('ignores a stale destination if another change removes a column during landing', async () => {
    const { list, items, commits } = list3();
    const handle = items[0]!;
    const finish = holdMotion(handle);
    dragToReorder(list, handle, handle, pointer('pointerdown', 50));
    handle.dispatchEvent(pointer('pointermove', 220));
    handle.dispatchEvent(pointer('pointerup', 220));
    items[2]!.remove();
    finish();
    await settle();
    expect(commits).toEqual([]);
    expect(items.map((i) => i.style.transform)).toEqual(['', '', '']);
  });

  it('commits nothing when it is cancelled (Escape) or let go where it was', () => {
    const { items, list, commits } = list3();
    const handle = items[1]!;
    dragToReorder(list, items[1]!, handle, pointer('pointerdown', 150));
    handle.dispatchEvent(pointer('pointermove', 300));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    handle.dispatchEvent(pointer('pointerup', 300));
    expect(commits).toEqual([]);
    expect(items.map((i) => i.style.transform)).toEqual(['', '', '']);
    dragToReorder(list, items[1]!, handle, pointer('pointerdown', 150));
    handle.dispatchEvent(pointer('pointermove', 170));
    handle.dispatchEvent(pointer('pointerup', 170));
    expect(commits).toEqual([]);
  });
});

describe('a key', () => {
  it('commits the move at once, once', () => {
    const { items, list, commits } = list3();
    expect(moveToReorder(list, items[2]!, 0)).toBe(true);
    expect(commits).toEqual([['c', 0]]);
    expect(moveToReorder(list, items[0]!, -1)).toBe(false);
    expect(commits).toEqual([['c', 0]]);
  });
});

describe("a Deck's columns moved by their grip", () => {
  function deck() {
    const [order, setOrder] = $signal(['a', 'b', 'c']);
    const moves: [string, number][] = [];
    const built: string[] = [];
    const column = (id: string) => {
      built.push(id);
      const grip = m$panelId(DeckHandle(), id);
      m$onMove(grip, (index: number) => {
        moves.push([id, index]);
        const next = order().filter((x) => x !== id);
        next.splice(index, 0, id);
        setOrder(next);
      });
      const e = m$panelId(DeckPanel(grip as HTMLElement), id);
      m$panelWidth(e, 390);
      m$panelGrow(e, true);
      // A column and the handle after it, as `Deck.bloom` draws each panel of the row.
      return [e, DeckSeparator()];
    };
    const dispose = mount(
      () =>
        DeckRow(
          $each(
            order,
            (id) => column(id()) as never,
            (id) => id(),
          ) as never,
        ),
      document.body,
    );
    const panels = () => [...document.querySelectorAll<HTMLElement>('.bl-deck-panel')];
    const grip = (id: string) =>
      document.querySelector<HTMLElement>(`.bl-deck-handle[data-deck-handle="${id}"]`)!;
    return { dispose, panels, grip, moves, built, setOrder };
  }

  it('holds an expanding column during a drag and cancels its pending scroll into view', async () => {
    const d = deck();
    try {
      const panel = d.panels()[0]!;
      let finish!: () => void;
      const sizing = {
        playState: 'running',
        effect: { getKeyframes: () => [{ flexBasis: '390px' }, { flexBasis: '788px' }] },
        finished: new Promise<void>((done) => {
          finish = done;
        }),
        pause: () => {
          sizing.playState = 'paused';
        },
        play: () => {
          sizing.playState = 'running';
        },
      };
      panel.getAnimations = () => [sizing as unknown as Animation];
      panel.scrollIntoView = jest.fn();
      revealDeckPanel(panel, () => true);
      d.grip('b').dispatchEvent(pointer('pointerdown', 150));
      expect(sizing.playState).toBe('paused');
      d.grip('b').dispatchEvent(pointer('pointercancel', 150));
      expect(sizing.playState).toBe('running');
      finish();
      await settle();
      expect(panel.scrollIntoView).not.toHaveBeenCalled();
      expect(d.moves).toEqual([]);
    } finally {
      d.dispose();
    }
  });

  it('a key moves the column once, and every column is the one it was (none built again)', async () => {
    const d = deck();
    try {
      const before = d.panels();
      d.grip('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      await settle();
      expect(d.moves).toEqual([['a', 2]]);
      expect(d.panels().map((p) => p.dataset.deckId)).toEqual(['b', 'c', 'a']);
      expect(d.panels()).toEqual([before[1], before[2], before[0]]);
      expect(d.built).toEqual(['a', 'b', 'c']);
    } finally {
      d.dispose();
    }
  });

  it('a removed column leaves its picture where it was, not at the start of the row', async () => {
    const d = deck();
    try {
      d.setOrder(['a', 'c']);
      await settle();
      const drawn = [
        ...document.querySelectorAll<HTMLElement>('.bl-deck-row > .bl-deck-panel'),
      ].map((p) => `${p.dataset.deckId}${p.classList.contains('bl-deck-ghost') ? ' (going)' : ''}`);
      expect(drawn).toEqual(['a', 'b (going)', 'c']);
    } finally {
      d.dispose();
    }
  });

  it('a moved column does not come in as a new one does: only a new column grows from nothing', async () => {
    const entries: string[] = [];
    const proto = HTMLElement.prototype as unknown as { animate?: unknown };
    proto.animate = function (this: HTMLElement, keyframes: Keyframe[]) {
      if (keyframes.some((k) => k.flexBasis === '0px')) entries.push(this.dataset.deckId ?? '');
      return { cancel() {}, finished: Promise.resolve() };
    };
    const d = deck();
    try {
      // The row is ready two frames after it is drawn.
      await frame();
      await frame();
      d.grip('c').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await settle();
      expect(d.panels().map((p) => p.dataset.deckId)).toEqual(['c', 'a', 'b']);
      expect(entries).toEqual([]);
      d.setOrder(['c', 'a', 'd', 'b']);
      await settle();
      expect(entries).toEqual(['d']);
    } finally {
      d.dispose();
      delete proto.animate;
    }
  });
});
