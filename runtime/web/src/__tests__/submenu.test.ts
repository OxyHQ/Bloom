/** @jest-environment jsdom */
// Submenus (`menu.ts`, `floating.ts`): beside the menu under a pointer that hovers (resting on the row opens it, the safe triangle keeps
// it while the pointer heads for it), in place of the menu's rows under a Back row on a touch screen or with no room, → / ← / Escape level
// by level, and a row chosen in any level closes them all.

import { AIM_MS, aiming, HOVER_OPEN_MS } from '../menu';
import { placeBeside } from '../floating';
import { root } from '../reactive';
import { keyboardShortcut } from '../shortcuts';
import { Button, Item, m$onPress, Menu, mount, Section, Submenu, Text } from '../index';

const flush = () => Promise.resolve();

describe('placeBeside', () => {
  const menu = { left: 100, right: 366 };
  it('goes past the menu’s end edge, its first row level with the row', () => {
    expect(placeBeside({ top: 200 }, menu, 266, 120, 1440, 900)).toEqual({
      left: 370,
      top: 194,
      side: 'end',
    });
  });
  it('flips to the start edge when the end has no room', () => {
    expect(placeBeside({ top: 200 }, { left: 700, right: 966 }, 266, 120, 1100, 900)).toEqual({
      left: 430,
      top: 194,
      side: 'start',
    });
  });
  it('fits on neither side on a narrow screen: none (the menu shows it in place)', () => {
    expect(placeBeside({ top: 200 }, { left: 73, right: 339 }, 266, 120, 412, 915)).toBeNull();
  });
  it('prefers the left in a right-to-left page', () => {
    expect(
      placeBeside({ top: 200 }, { left: 700, right: 966 }, 266, 120, 1440, 900, true)?.side,
    ).toBe('end');
    expect(
      placeBeside({ top: 200 }, { left: 700, right: 966 }, 266, 120, 1440, 900, true)?.left,
    ).toBe(430);
  });
  it('grows up from the viewport’s foot when it would run off it', () => {
    expect(placeBeside({ top: 850 }, menu, 266, 200, 1440, 900)?.top).toBe(692);
  });
});

describe('aiming (the safe triangle)', () => {
  const box = { left: 370, right: 636, top: 194, bottom: 400 };
  it('a diagonal move towards the submenu keeps it', () => {
    expect(aiming({ x: 200, y: 210 }, { x: 260, y: 240 }, box)).toBe(true);
  });
  it('a move away from it does not', () => {
    expect(aiming({ x: 200, y: 210 }, { x: 150, y: 260 }, box)).toBe(false);
    expect(aiming({ x: 200, y: 210 }, { x: 260, y: 160 }, box)).toBe(false);
  });
});

/** A menu with a submenu, mounted, its trigger pressed. Rects are laid out by hand (jsdom lays nothing out). */
function setup() {
  // Panels a test before left on their way out are not this one's.
  for (const old of document.querySelectorAll('.bl-floating')) old.remove();
  const copied = jest.fn();
  const host = document.createElement('div');
  document.body.appendChild(host);
  const dispose = mount(
    (() =>
      Menu(
        Button(Text('More')),
        Section(
          Item('Top'),
          Submenu('Share', m$onPress(Item('Copy link'), copied), Item('Email')),
          Item('Bottom'),
        ),
      )) as never,
    host,
  );
  (host.querySelector('button') as HTMLElement).click();
  const panel = document.querySelector('.bl-menu') as HTMLElement;
  const rect = (left: number, top: number, width: number, height: number) =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON() {},
    }) as DOMRect;
  panel.getBoundingClientRect = () => rect(100, 100, 266, 120);
  const rows = [...panel.querySelectorAll<HTMLElement>('.bl-menu-item')].filter(
    (r) => !r.closest('.bl-menu-subrows'),
  );
  rows.forEach((r, i) => {
    r.getBoundingClientRect = () => rect(106, 106 + i * 30, 254, 28);
  });
  return { host, dispose, panel, rows, copied };
}

const pointer = (target: HTMLElement, x: number, y: number) => {
  const e = new MouseEvent('pointermove', { bubbles: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'pointerType', { value: 'mouse' });
  target.dispatchEvent(e);
};

describe('a submenu beside its menu (a pointer that hovers, room beside it)', () => {
  let restore: () => void;
  beforeEach(() => {
    jest.useFakeTimers();
    const media = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes('hover: hover'),
      media: q,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    const view = document.documentElement;
    Object.defineProperty(view, 'clientWidth', { configurable: true, value: 1440 });
    Object.defineProperty(view, 'clientHeight', { configurable: true, value: 900 });
    restore = () => {
      window.matchMedia = media;
      delete (view as unknown as Record<string, unknown>).clientWidth;
      delete (view as unknown as Record<string, unknown>).clientHeight;
    };
  });
  afterEach(() => {
    jest.useRealTimers();
    restore();
  });

  it('opens after the pointer rests on its row, as a panel of its own (not inside the menu), and the row says so', () => {
    const { panel, rows, dispose, host } = setup();
    const share = rows[1]!;
    pointer(share, 200, 140);
    expect(document.querySelectorAll('.bl-menu')).toHaveLength(1);
    jest.advanceTimersByTime(HOVER_OPEN_MS);
    const menus = document.querySelectorAll<HTMLElement>('.bl-menu');
    expect(menus).toHaveLength(2);
    const sub = menus[1]!;
    expect(panel.contains(sub)).toBe(false);
    expect(sub.classList.contains('bl-glass')).toBe(true);
    expect(share.getAttribute('aria-expanded')).toBe('true');
    expect([...sub.querySelectorAll('.bl-menu-text')].map((n) => n.textContent)).toEqual([
      'Copy link',
      'Email',
    ]);
    // Beside the menu, its first row level with the row.
    expect(sub.style.left).toBe(`${366 + 4}px`);
    expect(sub.style.top).toBe(`${136 - 6}px`);
    dispose();
    host.remove();
  });

  it('a pointer heading for it across another row keeps it for a moment; one going elsewhere closes it at once', () => {
    const { rows, dispose, host } = setup();
    pointer(rows[1]!, 200, 140);
    jest.advanceTimersByTime(HOVER_OPEN_MS);
    const sub = document.querySelectorAll<HTMLElement>('.bl-menu')[1]!;
    sub.getBoundingClientRect = () =>
      ({ left: 370, top: 130, right: 636, bottom: 200, width: 266, height: 70 }) as DOMRect;
    // Diagonally down and to the right, over "Bottom": still on its way.
    pointer(rows[2]!, 260, 158);
    expect(rows[1]!.getAttribute('aria-expanded')).toBe('true');
    jest.advanceTimersByTime(AIM_MS);
    // It never arrived: the row it is over takes over.
    expect(rows[1]!.getAttribute('aria-expanded')).toBe('false');
    // Opened again, then the pointer goes back up to "Top", away from it: closed at once.
    pointer(rows[1]!, 200, 140);
    jest.advanceTimersByTime(HOVER_OPEN_MS);
    expect(rows[1]!.getAttribute('aria-expanded')).toBe('true');
    pointer(rows[0]!, 180, 112);
    expect(rows[1]!.getAttribute('aria-expanded')).toBe('false');
    dispose();
    host.remove();
  });

  it('→ opens it into its first row, ← and Escape close it back to its row, level by level', () => {
    const { panel, rows, dispose, host } = setup();
    rows[1]!.focus();
    panel.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    const sub = document.querySelectorAll<HTMLElement>('.bl-menu')[1]!;
    expect(document.activeElement?.textContent).toBe('Copy link');
    sub.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
    );
    expect(rows[1]!.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(rows[1]);
    // Escape closes the submenu alone; the menu stays.
    panel.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    (document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(rows[1]!.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(rows[1]);
    expect(host.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
    dispose();
    host.remove();
  });

  it('gives Escape to the menu before a shortcut on its containing panel', () => {
    const { host, panel, dispose } = setup();
    const dismiss = jest.fn();
    const unregister = root((stop) => {
      keyboardShortcut(host, 'Escape', [], dismiss);
      return stop;
    });
    const escape = () =>
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    panel.dispatchEvent(escape());
    expect(dismiss).not.toHaveBeenCalled();
    expect(host.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    host.dispatchEvent(escape());
    expect(dismiss).toHaveBeenCalledTimes(1);
    unregister();
    dispose();
    host.remove();
  });

  it('a row chosen in the submenu runs and every level closes', async () => {
    const { rows, copied, dispose, host } = setup();
    rows[1]!.click();
    const sub = document.querySelectorAll<HTMLElement>('.bl-menu')[1]!;
    const copy = [...sub.querySelectorAll<HTMLElement>('.bl-menu-item')].find(
      (r) => r.textContent === 'Copy link',
    )!;
    copy.click();
    await flush();
    expect(copied).toHaveBeenCalledTimes(1);
    expect(host.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
    expect(rows[1]!.getAttribute('aria-expanded')).toBe('false');
    dispose();
    host.remove();
  });
});

describe('a submenu on a touch screen', () => {
  it('replaces the menu’s rows under a Back row; Escape goes back one level, not out of the menu', () => {
    const { panel, rows, dispose, host } = setup();
    rows[1]!.click();
    const level = panel.querySelector('.bl-menu-level') as HTMLElement;
    expect(level.querySelector('.bl-menu-back')?.textContent).toBe('Share');
    expect(document.querySelectorAll('.bl-menu')).toHaveLength(1);
    (document.activeElement as HTMLElement).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(panel.querySelector('.bl-menu-level')).toBeNull();
    expect(document.activeElement).toBe(rows[1]);
    expect(host.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
    dispose();
    host.remove();
  });
});
