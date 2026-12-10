/** @jest-environment jsdom */
// A menu always fits the window (the owner's call, measured on the Pixel: an own post's ⋯ near the screen's foot opened a menu that ran
// off it, and its "Move to lane" submenu, shown in place on a phone, ran further off). It grows from its trigger's corner, flips up when
// it does not fit below, else is clamped inside the window and scrolls; when a submenu's rows take the menu's place (and when they give
// it back) the panel is placed again by the same rules, going there on the morph's curve.

import { Button, Item, Menu, mount, Section, Submenu, Text } from '../index';

const VW = 412;
const VH = 915;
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

/** jsdom has no PointerEvent: a mouse event that says it is a finger's. */
const touch = (type: string, init: MouseEventInit) => {
  const e = new MouseEvent(type, init);
  Object.defineProperty(e, 'pointerType', { value: 'touch' });
  return e;
};

let runs: { el: Element; frames: Keyframe[] }[];
beforeEach(() => {
  for (const old of document.querySelectorAll('.bl-floating')) old.remove();
  runs = [];
  Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: VW });
  Object.defineProperty(document.documentElement, 'clientHeight', {
    configurable: true,
    value: VH,
  });
  // A phone: no pointer that hovers (submenus in place), motion on.
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  (Element.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    frames: Keyframe[],
  ) {
    runs.push({ el: this, frames });
    return { finished: Promise.resolve(), cancel() {} };
  };
});

/** A menu on a trigger at (352, `top`), its own rows `base` high, its submenu's `level` high (as laid out, under the panel's max height). */
function open(top: number, base: number, level: number, around?: HTMLElement) {
  const host = document.createElement('div');
  (around ?? document.body).appendChild(host);
  if (around) document.body.appendChild(around);
  const dispose = mount(
    (() =>
      Menu(
        Button(Text('⋯')),
        Section(
          Item('Insights'),
          Submenu('Move to lane', Item('No lane'), Item('Oxy')),
          Item('Delete'),
        ),
      )) as never,
    host,
  );
  const trigger = host.querySelector('button') as HTMLElement;
  trigger.getBoundingClientRect = () => rect(352, top, 44, 44);
  for (const el of [trigger, trigger.parentElement as HTMLElement])
    el.getBoundingClientRect = () => rect(352, top, 44, 44);
  // jsdom lays nothing out: the panel is 266 wide and as tall as what it shows, never past its max height (`floating.ts` sets it).
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('bl-floating') ? 266 : 44;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      if (!this.classList.contains('bl-floating')) return 44;
      const tall = this.querySelector('.bl-menu-level') ? level : base;
      const max = Number.parseFloat(this.style.maxHeight);
      return Number.isFinite(max) ? Math.min(tall, max) : tall;
    },
  });
  trigger.click();
  const panel = document.querySelector('.bl-menu') as HTMLElement;
  // The panel's box is what it was placed at.
  panel.getBoundingClientRect = () =>
    rect(
      Number.parseFloat(panel.style.left),
      Number.parseFloat(panel.style.top),
      panel.offsetWidth,
      panel.offsetHeight,
    );
  const fits = () => {
    const t = Number.parseFloat(panel.style.top);
    return t >= 0 && t + panel.offsetHeight <= VH;
  };
  const row = (text: string) =>
    [...panel.querySelectorAll<HTMLElement>('.bl-menu-item')].find((r) =>
      r.textContent?.startsWith(text),
    )!;
  return { panel, fits, row, done: () => (dispose(), host.remove()) };
}

describe('a menu fits the window', () => {
  test('a trigger near the foot: the menu grows up from the trigger’s bottom corner', () => {
    const { panel, fits, done } = open(821, 220, 462);
    expect(panel.style.top).toBe(`${865 - 220}px`);
    expect(panel.style.left).toBe(`${396 - 266}px`);
    expect(fits()).toBe(true);
    done();
  });

  test('a submenu shown in place, taller than the room below: the panel is placed again and still fits, on the morph’s curve', () => {
    const { panel, fits, row, done } = open(821, 220, 462);
    runs = [];
    row('Move to lane').click();
    expect(panel.querySelector('.bl-menu-level')).not.toBeNull();
    // Up from the trigger's bottom corner, as tall as its rows.
    expect(panel.style.top).toBe(`${865 - 462}px`);
    expect(fits()).toBe(true);
    // From the box before (the menu's) to the box after (its submenu's).
    const box = runs.find((r) => r.el === panel);
    expect(box?.frames[0]).toMatchObject({ top: `${865 - 220}px`, height: '220px' });
    expect(box?.frames[1]).toMatchObject({ top: `${865 - 462}px`, height: '462px' });
    // Back to the menu's rows: placed again for them.
    (panel.querySelector('.bl-menu-back') as HTMLElement).click();
    expect(panel.querySelector('.bl-menu-level')).toBeNull();
    expect(panel.style.top).toBe(`${865 - 220}px`);
    done();
  });

  test('rows taller than the window: clamped inside it (8 px), the panel scrolls', () => {
    const { panel, fits, row, done } = open(400, 220, 2000);
    row('Move to lane').click();
    expect(panel.style.maxHeight).toBe(`${VH - 16}px`);
    expect(panel.style.top).toBe('8px');
    expect(fits()).toBe(true);
    done();
  });

  test('a press and release on the submenu’s row (a finger) opens its level in place and keeps the menu open', async () => {
    const { panel, row, done } = open(821, 220, 462);
    const target = row('Move to lane');
    const r = target.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, clientX: 267, clientY: 735 };
    target.dispatchEvent(touch('pointerdown', at));
    target.dispatchEvent(new MouseEvent('mousedown', at));
    target.dispatchEvent(touch('pointerup', at));
    target.dispatchEvent(new MouseEvent('mouseup', at));
    target.dispatchEvent(new MouseEvent('click', at));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(r).toBeDefined();
    expect(document.querySelector('.bl-floating.bl-menu')).toBe(panel);
    expect(panel.isConnected).toBe(true);
    expect(panel.classList.contains('bl-floating-out')).toBe(false);
    expect(panel.querySelector('.bl-menu-level')).not.toBeNull();
    done();
  });

  test('a menu opened inside a pressable view with a theme of its own (a post card in its author’s colours): a press in the menu stays in it', async () => {
    // The panel is mounted in the view that gives its trigger its theme (`mountSurface`), here a pressable card: its rows' clicks must not
    // reach the card (an own post's ⋯ → "Move to lane" opened the post instead, and the menu went with the page).
    const card = document.createElement('div');
    card.setAttribute('data-bloom-scope', 'author');
    const pressed = jest.fn();
    card.addEventListener('click', pressed);
    const { panel, row, done } = open(821, 220, 462, card);
    expect(card.contains(panel)).toBe(true);
    // (The trigger's own press is the trigger's business.)
    pressed.mockClear();
    row('Move to lane').click();
    expect(panel.querySelector('.bl-menu-level')).not.toBeNull();
    expect(panel.classList.contains('bl-floating-out')).toBe(false);
    expect(pressed).not.toHaveBeenCalled();
    // A row that runs its action closes the menu, and still presses nothing behind it.
    (panel.querySelector('.bl-menu-level .bl-menu-item:not(.bl-menu-back)') as HTMLElement).click();
    expect(pressed).not.toHaveBeenCalled();
    done();
    card.remove();
  });
});
