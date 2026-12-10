/** @jest-environment jsdom */
// A menu grows out of its trigger (ADR 0015, the owner's call on the profile's ⋯): its first frame is the trigger's rectangle, its last
// the menu's, whose corner sits on the trigger's matching corner (top-trailing for a trigger on the end half of the window), growing
// towards the window's middle; it grows up from the trigger's bottom only when it does not fit below; it closes back into the trigger.

import { openFloating, placeFromTrigger } from '../floating';

const VW = 412;
const VH = 915;
const box = (left: number, top: number, w: number, h: number) => ({
  left,
  top,
  right: left + w,
  bottom: top + h,
  width: w,
  height: h,
  x: left,
  y: top,
  toJSON() {},
});

describe('placeFromTrigger', () => {
  test('a trailing toolbar button: the menu’s top-right corner on the button’s', () => {
    const t = box(356, 12, 44, 44);
    expect(placeFromTrigger(t, 220, 300, VW, VH)).toEqual({
      left: 400 - 220,
      top: 12,
      corner: 'top-right',
    });
  });
  test('a leading toolbar button: the menu’s top-left corner on the button’s', () => {
    const t = box(12, 12, 44, 44);
    expect(placeFromTrigger(t, 220, 300, VW, VH)).toEqual({
      left: 12,
      top: 12,
      corner: 'top-left',
    });
  });
  test('a trigger near the bottom: the menu grows up from the trigger’s bottom corner', () => {
    const t = box(340, 820, 44, 44);
    expect(placeFromTrigger(t, 220, 300, VW, VH)).toEqual({
      left: 384 - 220,
      top: 864 - 300,
      corner: 'bottom-right',
    });
  });
  test('it flips up only when it does not fit below', () => {
    const t = box(20, 500, 44, 44);
    expect(placeFromTrigger(t, 200, 400, VW, VH).corner).toBe('top-left');
    expect(placeFromTrigger(t, 200, 420, VW, VH).corner).toBe('bottom-left');
  });
  test('a trigger closer to the edge than the gutter keeps its own edge', () => {
    const t = box(364, 4, 44, 44);
    const at = placeFromTrigger(t, 220, 300, VW, VH);
    expect(at.left + 220).toBe(408);
    expect(at.top).toBe(4);
  });
  test('the profile’s ⋯ on the Pixel (412 px): a 266 × 229 menu from the button at 352, 171', () => {
    const t = box(352, 171, 44, 44);
    expect(placeFromTrigger(t, 266, 229, VW, VH)).toEqual({
      left: 396 - 266,
      top: 171,
      corner: 'top-right',
    });
  });
  test('a menu wider than the room is clamped inside the window', () => {
    const t = box(356, 12, 44, 44);
    expect(placeFromTrigger(t, 500, 300, VW, VH).left).toBe(8);
  });
});

describe('the morph', () => {
  let rects: Map<Element, ReturnType<typeof box>>;
  let runs: { el: Element; frames: Keyframe[] }[];
  beforeEach(() => {
    document.body.innerHTML = '';
    rects = new Map();
    runs = [];
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: VW,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      configurable: true,
      value: VH,
    });
    Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
      configurable: true,
      value(this: Element) {
        return rects.get(this) ?? box(0, 0, 0, 0);
      },
    });
    (Element.prototype as unknown as { animate: unknown }).animate = function (
      this: Element,
      frames: Keyframe[],
    ) {
      runs.push({ el: this, frames });
      return { finished: Promise.resolve(), cancel() {} };
    };
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener() {},
      removeEventListener() {},
    })) as never;
  });

  function open(trigger: ReturnType<typeof box>) {
    const button = document.body.appendChild(document.createElement('button'));
    rects.set(button, trigger);
    const panel = document.createElement('div');
    panel.className = 'bl-floating';
    Object.defineProperty(panel, 'offsetWidth', { configurable: true, value: 220 });
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, value: 300 });
    const floating = openFloating({
      anchor: button,
      trigger: button,
      panel,
      minWidth: 200,
      dismiss: () => {},
    });
    const morph = runs.filter((r) => r.el === panel);
    return { button, panel, floating, morph };
  }

  test('opening: the first frame is the trigger, the last the menu with its top-right corner on the trigger’s', () => {
    const { morph } = open(box(356, 12, 44, 44));
    const [first, last] = morph[0]!.frames;
    expect([first!.left, first!.top, first!.width, first!.height]).toEqual([
      '356px',
      '12px',
      '44px',
      '44px',
    ]);
    expect([last!.left, last!.top, last!.width, last!.height]).toEqual([
      '180px',
      '12px',
      '220px',
      '300px',
    ]);
    // The shared corner: the trigger's top-right is the menu's.
    expect(parseFloat(last!.left as string) + 220).toBe(400);
  });

  test('closing goes back into the trigger where it is now', () => {
    const { button, floating, panel } = open(box(356, 12, 44, 44));
    rects.set(button, box(356, 40, 44, 44));
    runs = [];
    floating.close();
    const close = runs.find((r) => r.el === panel)!;
    const end = close.frames[close.frames.length - 1]!;
    expect([end.left, end.top, end.width, end.height]).toEqual(['356px', '40px', '44px', '44px']);
  });

  test('a trigger at the bottom: the menu grows up, its bottom-right corner on the trigger’s', () => {
    const { morph } = open(box(340, 820, 44, 44));
    const last = morph[0]!.frames[1]!;
    expect([last.left, last.top]).toEqual(['164px', '564px']);
  });
});
