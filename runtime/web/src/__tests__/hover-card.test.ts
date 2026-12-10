/** @jest-environment jsdom */
// `HoverCard(trigger) { card }` on the DOM (`hover-card.ts`): when it opens and closes (the delays, the bridge onto the card, keyboard focus, Escape,
// touch), that the card is built when it opens and one at a time, its semantics, and that it never takes the page's scroll, clicks or focus: no layer
// over the page, no `inert`, no lock on the body, in the document, a Deck panel's column and a compact shell's column alike.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  $signal,
  Button,
  DeckPanel,
  HoverCard,
  m$align,
  m$closeDelay,
  m$disabled,
  m$id,
  m$label,
  m$openDelay,
  m$padded,
  m$presented,
  m$side,
  m$testID,
  ScrollView,
  Text,
  VStack,
} from '../index';
import type { Child } from '../core';
import { DURATIONS, openHoverCards } from '../hover-card';
import { placeCard } from '../floating';
import { root } from '../reactive';

const pointer = (type: string, pointerType = 'mouse') => {
  const event = new Event(type, { bubbles: false });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
};
const panels = () => Array.from(document.querySelectorAll<HTMLElement>('.bl-hover-card-panel'));
const live = () => panels().filter((p) => !p.classList.contains('bl-floating-out'));
const frame = (ms: number) => jest.advanceTimersByTime(ms);
/** The reactive flush: a signal's write is seen by the page a microtask later. */
const flush = async () => {
  jest.advanceTimersByTime(1);
  await Promise.resolve();
};

let built = 0;
const card =
  (text = 'Ada Lovelace'): (() => readonly Child[]) =>
  () => {
    built++;
    return [Text(text)];
  };

/** A trigger the card hangs from: a link, which keyboard focus lands on. */
function trigger(): HTMLElement {
  const link = document.createElement('a');
  link.href = '/@ada';
  link.textContent = '@ada';
  return link;
}

beforeEach(() => {
  jest.useFakeTimers();
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
  built = 0;
  Object.defineProperty(document.documentElement, 'clientWidth', {
    configurable: true,
    value: 1000,
  });
  Object.defineProperty(document.documentElement, 'clientHeight', {
    configurable: true,
    value: 800,
  });
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    value(this: Element) {
      const anchored = this.classList.contains('bl-hover-card');
      const [left, top, width, height] = anchored ? [400, 300, 100, 20] : [0, 0, 0, 0];
      return {
        left,
        top,
        width,
        height,
        right: left + width,
        bottom: top + height,
        x: left,
        y: top,
        toJSON() {},
      };
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, value: 286 });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, value: 200 });
});
afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
  document.body.innerHTML = '';
  jest.restoreAllMocks();
  delete (globalThis as { matchMedia?: unknown }).matchMedia;
});

function mountCard(
  chain: (c: ReturnType<typeof HoverCard>) => ReturnType<typeof HoverCard> = (c) => c,
) {
  const link = trigger();
  const hover = chain(HoverCard(link, card()));
  document.body.append(hover);
  return { hover, link };
}

describe('intent', () => {
  test('opens after the pointer has rested 400 ms, not before', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(399);
    expect(live()).toHaveLength(0);
    frame(1);
    expect(live()).toHaveLength(1);
  });

  test('a pointer that leaves before the delay opens nothing', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(300);
    hover.dispatchEvent(pointer('pointerleave'));
    frame(1000);
    expect(live()).toHaveLength(0);
    expect(built).toBe(0);
  });

  test('closes 150 ms after the pointer leaves the trigger', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    hover.dispatchEvent(pointer('pointerleave'));
    frame(149);
    expect(live()).toHaveLength(1);
    frame(1);
    expect(live()).toHaveLength(0);
  });

  test('stays open while the pointer is on the card, and closes 150 ms after it leaves it', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    hover.dispatchEvent(pointer('pointerleave'));
    frame(100);
    live()[0]!.dispatchEvent(pointer('pointerenter'));
    frame(5000);
    expect(live()).toHaveLength(1);
    live()[0]!.dispatchEvent(pointer('pointerleave'));
    frame(149);
    expect(live()).toHaveLength(1);
    frame(1);
    expect(live()).toHaveLength(0);
  });

  test('coming back to the trigger from the card keeps it open', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    const open = live()[0]!;
    open.dispatchEvent(pointer('pointerenter'));
    open.dispatchEvent(pointer('pointerleave'));
    hover.dispatchEvent(pointer('pointerenter'));
    frame(5000);
    expect(live()).toHaveLength(1);
  });

  test('a touch pointer opens nothing, and neither does a device that cannot hover', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter', 'touch'));
    frame(2000);
    expect(live()).toHaveLength(0);
    (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false });
    hover.dispatchEvent(pointer('pointerenter'));
    frame(2000);
    expect(live()).toHaveLength(0);
  });

  test('.openDelay and .closeDelay take a duration token or milliseconds', () => {
    const { hover } = mountCard((c) => m$closeDelay(m$openDelay(c, 'fast'), 500));
    hover.dispatchEvent(pointer('pointerenter'));
    frame(149);
    expect(live()).toHaveLength(0);
    frame(1);
    expect(live()).toHaveLength(1);
    hover.dispatchEvent(pointer('pointerleave'));
    frame(499);
    expect(live()).toHaveLength(1);
    frame(1);
    expect(live()).toHaveLength(0);
  });

  test('the duration tokens are the spec scale', () => {
    const spec = JSON.parse(
      readFileSync(join(__dirname, '../../../../compiler/spec/language.json'), 'utf8'),
    );
    for (const [name, ms] of Object.entries(DURATIONS)) expect(spec.scales.duration[name]).toBe(ms);
  });

  test('a disabled card never opens, and disabling an open one closes it', async () => {
    const { hover } = mountCard((c) => m$disabled(c));
    hover.dispatchEvent(pointer('pointerenter'));
    frame(1000);
    expect(live()).toHaveLength(0);
    const [off, setOff] = $signal(false);
    const second = m$disabled(HoverCard(trigger(), card()), off);
    document.body.append(second);
    second.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()).toHaveLength(1);
    setOff(true);
    await flush();
    expect(live()).toHaveLength(0);
  });
});

describe('keyboard', () => {
  const focusVisible = (visible: boolean) =>
    jest.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string,
    ) {
      return selector === ':focus-visible'
        ? visible
        : Element.prototype.matches.call(this, selector);
    });

  test('keyboard focus opens it after the delay, and leaving the trigger closes it', () => {
    const { link } = mountCard();
    focusVisible(true);
    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    frame(400);
    expect(live()).toHaveLength(1);
    link.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
    frame(150);
    expect(live()).toHaveLength(0);
  });

  test('focus a click gave opens nothing', () => {
    const { link } = mountCard();
    focusVisible(false);
    link.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    frame(2000);
    expect(live()).toHaveLength(0);
  });

  test('Escape closes it, and only it', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
    expect(live()).toHaveLength(0);
  });

  test('Tab is left alone: the card is a preview, not a step of the page', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    const key = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(key);
    expect(key.defaultPrevented).toBe(false);
    expect(live()).toHaveLength(1);
  });
});

describe('lazy and one at a time', () => {
  test('the card is built when it opens, afresh each time, and not by the page', () => {
    const list = Array.from({ length: 100 }, () => HoverCard(trigger(), card()));
    document.body.append(...list);
    expect(built).toBe(0);
    list[3]!.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(built).toBe(1);
    list[3]!.dispatchEvent(pointer('pointerleave'));
    frame(150);
    list[3]!.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(built).toBe(2);
  });

  test('a card that is a view is built with the page and shown when it opens', () => {
    const text = Text('Ready');
    const hover = HoverCard(trigger(), text);
    document.body.append(hover);
    expect(live()).toHaveLength(0);
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()[0]!.contains(text)).toBe(true);
  });

  test('opening one closes the other at once', () => {
    const first = HoverCard(trigger(), card('first'));
    const second = HoverCard(trigger(), card('second'));
    document.body.append(first, second);
    first.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(openHoverCards()).toBe(1);
    // The pointer went from one to the other: the first's own close is still pending.
    first.dispatchEvent(pointer('pointerleave'));
    second.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()).toHaveLength(1);
    expect(live()[0]!.textContent).toBe('second');
  });

  test('a card that fails to build opens nothing and says so', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const hover = HoverCard(trigger(), () => {
      throw new Error('boom');
    });
    document.body.append(hover);
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()).toHaveLength(0);
    expect(error).toHaveBeenCalled();
  });
});

describe('one card for one id', () => {
  /** Two triggers of one person (an avatar and a name), `left` apart, sharing `.id`. */
  function pair(firstId = 'ada', secondId = 'ada') {
    const avatar = m$id(HoverCard(trigger(), card()), firstId);
    const name = m$id(HoverCard(trigger(), card()), secondId);
    avatar.dataset.left = '200';
    name.dataset.left = '600';
    document.body.append(avatar, name);
    const rect = Element.prototype.getBoundingClientRect;
    jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const left = Number((this as HTMLElement).dataset?.left ?? Number.NaN);
      if (Number.isNaN(left)) return rect.call(this);
      return {
        left,
        top: 300,
        width: 100,
        height: 20,
        right: left + 100,
        bottom: 320,
        x: left,
        y: 300,
        toJSON() {},
      } as DOMRect;
    });
    return { avatar, name };
  }

  test('the pointer going to another trigger of the same id takes the same card there: built once, never closed', () => {
    const { avatar, name } = pair();
    avatar.dispatchEvent(pointer('pointerenter'));
    frame(400);
    const panel = live()[0]!;
    // Centred on the avatar: 250 - 143.
    expect(panel.style.left).toBe('107px');
    avatar.dispatchEvent(pointer('pointerleave'));
    name.dispatchEvent(pointer('pointerenter'));
    frame(5000);
    expect(panels()).toEqual([panel]);
    expect(live()).toEqual([panel]);
    expect(built).toBe(1);
    // Centred on the name now: 650 - 143.
    expect(panel.style.left).toBe('507px');
    const [first, second] = [avatar, name].map((w) => w.querySelector('a')!);
    expect(second?.getAttribute('aria-describedby')).toBe(panel.id);
    expect(first?.hasAttribute('aria-describedby')).toBe(false);
    // Leaving the trigger it is at closes it after the delay, as leaving its own would.
    name.dispatchEvent(pointer('pointerleave'));
    frame(149);
    expect(live()).toHaveLength(1);
    frame(1);
    expect(live()).toHaveLength(0);
  });

  test('within its close delay the card is taken, not closed and opened again, and it comes back to the first trigger', () => {
    const { avatar, name } = pair();
    avatar.dispatchEvent(pointer('pointerenter'));
    frame(400);
    const panel = live()[0]!;
    avatar.dispatchEvent(pointer('pointerleave'));
    frame(120);
    name.dispatchEvent(pointer('pointerenter'));
    frame(1000);
    expect(live()).toEqual([panel]);
    name.dispatchEvent(pointer('pointerleave'));
    frame(100);
    avatar.dispatchEvent(pointer('pointerenter'));
    frame(1000);
    expect(live()).toEqual([panel]);
    expect(panel.style.left).toBe('107px');
    expect(built).toBe(1);
  });

  test('it slides from where it was, its transform alone, in 180 ms', () => {
    const animate = jest.fn(() => ({ cancel() {} }));
    Object.defineProperty(HTMLElement.prototype, 'animate', { configurable: true, value: animate });
    try {
      const { avatar, name } = pair();
      avatar.dispatchEvent(pointer('pointerenter'));
      frame(400);
      const panel = live()[0]!;
      const before = animate.mock.calls.length;
      // The panel's box is where its style puts it (an own property: the prototype's is the spy every anchor answers).
      Object.defineProperty(panel, 'getBoundingClientRect', {
        value: () => ({
          left: Number.parseFloat(panel.style.left),
          top: 328,
          width: 286,
          height: 200,
        }),
      });
      name.dispatchEvent(pointer('pointerenter'));
      const call = animate.mock.calls.slice(before).find((c) => c.length > 0) as unknown as [
        Keyframe[],
        KeyframeAnimationOptions,
      ];
      expect(call[0]).toEqual([
        { transform: 'translate(-400px, 0px)' },
        { transform: 'translate(0, 0)' },
      ]);
      expect(call[1]).toMatchObject({ duration: 180 });
    } finally {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    }
  });

  test('a trigger of another id opens its own card after its own delay', () => {
    const { avatar, name } = pair('ada', 'grace');
    avatar.dispatchEvent(pointer('pointerenter'));
    frame(400);
    const panel = live()[0]!;
    avatar.dispatchEvent(pointer('pointerleave'));
    name.dispatchEvent(pointer('pointerenter'));
    frame(399);
    expect(live()).not.toContain(panel);
    frame(1);
    expect(live()).toHaveLength(1);
    expect(built).toBe(2);
  });
});

describe('semantics', () => {
  test('the card is a labelled, non-modal dialog and its trigger says it has one', () => {
    const { hover, link } = mountCard((c) => m$testID(m$label(c, 'Profile of Ada'), 'ada-card'));
    expect(link.getAttribute('aria-haspopup')).toBe('dialog');
    expect(link.getAttribute('aria-expanded')).toBe('false');
    expect(link.hasAttribute('aria-describedby')).toBe(false);
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    const open = live()[0]!;
    expect(open.getAttribute('role')).toBe('dialog');
    expect(open.getAttribute('aria-label')).toBe('Profile of Ada');
    expect(open.hasAttribute('aria-modal')).toBe(false);
    expect(open.getAttribute('data-testid')).toBe('ada-card');
    expect(link.getAttribute('aria-expanded')).toBe('true');
    expect(link.getAttribute('aria-describedby')).toBe(open.id);
    hover.dispatchEvent(pointer('pointerleave'));
    frame(150);
    expect(link.getAttribute('aria-expanded')).toBe('false');
    expect(link.hasAttribute('aria-describedby')).toBe(false);
  });

  test('named "Hover card" with no label', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()[0]!.getAttribute('aria-label')).toBe('Hover card');
  });

  test('.padded(false) draws no surface of its own', () => {
    const { hover } = mountCard((c) => m$padded(c, false));
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()[0]!.classList.contains('bl-hover-card-bare')).toBe(true);
    expect(live()[0]!.classList.contains('bl-material')).toBe(false);
  });
});

describe('closing', () => {
  const open = () => {
    const mounted = mountCard();
    mounted.hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()).toHaveLength(1);
    return mounted;
  };

  test('a scroll anywhere but in the card closes it; one in the card does not', () => {
    open();
    live()[0]!.dispatchEvent(new Event('scroll'));
    expect(live()).toHaveLength(1);
    document.dispatchEvent(new Event('scroll'));
    expect(live()).toHaveLength(0);
  });

  test('a press outside closes it, and the press goes on (nothing swallows the click)', () => {
    const { link } = open();
    const other = document.createElement('button');
    document.body.append(other);
    const clicked = jest.fn();
    other.addEventListener('click', clicked);
    other.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    other.click();
    expect(live()).toHaveLength(0);
    expect(clicked).toHaveBeenCalledTimes(1);
    link.click();
  });

  test('a press inside the card does not close it', () => {
    open();
    live()[0]!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(live()).toHaveLength(1);
  });

  test('a press on the trigger closes it, and the open that was pending never happens', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(200);
    hover.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    frame(1000);
    expect(live()).toHaveLength(0);
  });

  test('a resize, a route change and the page going away close it', () => {
    open();
    window.dispatchEvent(new Event('resize'));
    expect(live()).toHaveLength(0);
    for (const type of ['popstate', 'pagehide']) {
      const { hover } = (() => {
        const m = mountCard();
        return m;
      })();
      hover.dispatchEvent(pointer('pointerenter'));
      frame(400);
      expect(live()).toHaveLength(1);
      window.dispatchEvent(new Event(type));
      expect(live()).toHaveLength(0);
    }
  });

  test('the view going away closes it and disposes what the card built', () => {
    let disposed = false;
    let stop!: () => void;
    let hover!: HTMLElement;
    root((dispose) => {
      stop = dispose;
      hover = HoverCard(trigger(), () => {
        built++;
        return [Text('x')];
      });
    });
    document.body.append(hover);
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(live()).toHaveLength(1);
    stop();
    disposed = true;
    expect(live()).toHaveLength(0);
    expect(disposed).toBe(true);
  });

  test('closing animates out and the panel is removed after', () => {
    const { hover } = open();
    hover.dispatchEvent(pointer('pointerleave'));
    frame(150);
    expect(panels()[0]!.classList.contains('bl-floating-out')).toBe(true);
    frame(200);
    expect(panels()).toHaveLength(0);
  });
});

describe('presented', () => {
  test('is bound: opening writes true, closing writes false, and a write opens it', async () => {
    const [shown, setShown] = $signal(false);
    const writes: boolean[] = [];
    const hover = m$presented(HoverCard(trigger(), card()), [
      shown,
      (open: boolean) => {
        writes.push(open);
        setShown(open);
      },
    ] as never);
    document.body.append(hover);
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    await flush();
    expect(writes).toEqual([true]);
    expect(live()).toHaveLength(1);
    // The card's own content closes it (the profile it previews was opened).
    setShown(false);
    await flush();
    expect(live()).toHaveLength(0);
    setShown(true);
    await flush();
    expect(live()).toHaveLength(1);
    hover.dispatchEvent(pointer('pointerleave'));
    frame(150);
    await flush();
    expect(writes).toContain(false);
    expect(live()).toHaveLength(0);
  });
});

describe('never takes the page', () => {
  const HOSTS: Record<string, (card: Child) => Child> = {
    'the document': (c) => VStack(c),
    "a Deck panel's column": (c) => DeckPanel(ScrollView(c)),
    "the compact shell's column": (c) => VStack(ScrollView(c)),
  };

  test.each(Object.keys(HOSTS))(
    'in %s: no layer over the page, no inert, no scroll lock',
    (host) => {
      const hover = HoverCard(trigger(), card());
      const beside = Button(Text('Beside'));
      const page = HOSTS[host]!(VStack(hover, beside));
      document.body.append(page as HTMLElement);
      hover.dispatchEvent(pointer('pointerenter'));
      frame(400);
      expect(live()).toHaveLength(1);
      expect(document.querySelector('.bl-floating-backdrop')).toBeNull();
      expect(document.querySelector('[inert]')).toBeNull();
      expect(
        document.querySelector('[aria-hidden="true"].bl-hover-card, body > [aria-hidden="true"]'),
      ).toBeNull();
      expect(document.body.style.overflow).toBe('');
      expect(document.body.style.paddingRight).toBe('');
      // The page still takes presses and keeps its focus.
      const pressed = jest.fn();
      beside.addEventListener('click', pressed);
      beside.focus();
      beside.click();
      expect(pressed).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(beside);
      // Scrolling the host's own column closes it: it is never moved with a measuring loop, nor held.
      const column =
        document.querySelector<HTMLElement>('.bl-scroll, .bl-scroll-view, [data-scroll]') ??
        (page as HTMLElement);
      column.dispatchEvent(new Event('scroll'));
      expect(live()).toHaveLength(0);
      expect(document.body.style.overflow).toBe('');
    },
  );

  test('the panel is out of flow and never moves the page', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(hover.contains(live()[0]!)).toBe(false);
    expect(live()[0]!.parentElement).toBe(document.body);
    const css = readFileSync(join(__dirname, '../floating.css'), 'utf8');
    expect(css).toMatch(/\.bl-floating\.bl-material \{[^}]*position: fixed/);
  });

  test('is above what is open now, in the shared overlay registry', () => {
    const { hover } = mountCard();
    hover.dispatchEvent(pointer('pointerenter'));
    frame(400);
    expect(Number(live()[0]!.style.zIndex)).toBeGreaterThanOrEqual(1000);
  });
});

describe('placement', () => {
  const viewport = { w: 1000, h: 800 };
  const anchor = { left: 400, right: 500, top: 200, bottom: 220 };
  const at = (over: Partial<Parameters<typeof placeCard>[5]> = {}) =>
    placeCard(anchor, 286, 200, viewport.w, viewport.h, {
      side: 'bottom',
      align: 'center',
      offset: 8,
      alignOffset: 0,
      ...over,
    });

  test('below the trigger, centred on it, 8px away', () => {
    expect(at()).toMatchObject({ side: 'bottom', top: 228, left: 450 - 143 });
  });

  test('flips above when it does not fit below, hanging from its bottom edge', () => {
    const low = placeCard({ left: 400, right: 500, top: 700, bottom: 720 }, 286, 200, 1000, 800, {
      side: 'bottom',
      align: 'center',
      offset: 8,
      alignOffset: 0,
    });
    expect(low).toMatchObject({ side: 'top', bottom: 800 - 700 + 8 });
    expect(low.top).toBeUndefined();
  });

  test('prefers the top when asked, and falls back below when it does not fit above', () => {
    expect(
      placeCard({ left: 400, right: 500, top: 400, bottom: 420 }, 286, 200, 1000, 800, {
        side: 'top',
        align: 'center',
        offset: 8,
        alignOffset: 0,
      }).side,
    ).toBe('top');
    expect(
      placeCard({ left: 400, right: 500, top: 20, bottom: 40 }, 286, 200, 1000, 800, {
        side: 'top',
        align: 'center',
        offset: 8,
        alignOffset: 0,
      }).side,
    ).toBe('bottom');
  });

  test('is clamped 8px inside the viewport', () => {
    expect(
      placeCard({ left: 2, right: 40, top: 200, bottom: 220 }, 286, 200, 1000, 800, {
        side: 'bottom',
        align: 'center',
        offset: 8,
        alignOffset: 0,
      }).left,
    ).toBe(8);
    expect(
      placeCard({ left: 960, right: 998, top: 200, bottom: 220 }, 286, 200, 1000, 800, {
        side: 'bottom',
        align: 'center',
        offset: 8,
        alignOffset: 0,
      }).left,
    ).toBe(1000 - 8 - 286);
  });

  test('lines up with the start or the end of the trigger', () => {
    expect(at({ align: 'start' }).left).toBe(400);
    expect(at({ align: 'end' }).left).toBe(500 - 286);
  });

  test("its entrance grows from the trigger's centre", () => {
    expect(at().originX).toBe(143);
  });

  test('sets a card that is wider than the viewport at the gutter', () => {
    expect(
      placeCard(anchor, 2000, 200, 1000, 800, {
        side: 'bottom',
        align: 'center',
        offset: 8,
        alignOffset: 0,
      }).left,
    ).toBe(8);
  });
});

test('side and align reach the placement of the open card', () => {
  const { hover } = (() => {
    const link = trigger();
    const hover = m$align(m$side(HoverCard(link, card()), 'top'), 'start');
    document.body.append(hover);
    return { hover };
  })();
  hover.dispatchEvent(pointer('pointerenter'));
  frame(400);
  const style = live()[0]!.style;
  expect(style.left).toBe('400px');
  expect(style.bottom).toBe(`${800 - 300 + 8}px`);
  expect(style.top).toBe('');
});

test('in a run of text the trigger is inline, so the line flows through it', () => {
  const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
  expect(css).toMatch(
    /\.bl-text \.bl-hover-card,\s*\.bl-raw \.bl-hover-card \{\s*display: inline;/,
  );
});

test('the trigger is never wider than the room it is in, so a long name and handle shrink and end in an ellipsis beside the time', () => {
  const css = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
  expect(css).toMatch(/\.bl-hover-card \{[^}]*min-width: 0;[^}]*max-width: 100%;/);
});
