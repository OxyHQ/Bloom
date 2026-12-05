/** @jest-environment jsdom */
// A menu opens as one surface from its trigger's rectangle and corner to its own (`surfaceMorph` on Android): one animation of the panel's box
// that starts as the trigger's, the rows entering over 0.45..0.85, the trigger fading under it; closing runs back and the trigger returns.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { Button, Item, Menu, mount, Text } from '../index';

type Recorded = { target: Element; frames: Keyframe[]; options: KeyframeAnimationOptions };
const recorded: Recorded[] = [];
const finished = { finished: Promise.resolve(), cancel: jest.fn(), reverse: jest.fn() };

beforeEach(() => {
  recorded.length = 0;
  document.body.innerHTML = '';
  (Element.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    recorded.push({ target: this, frames, options });
    return finished;
  };
  Object.defineProperty(Element.prototype, 'getBoundingClientRect', {
    configurable: true,
    value() {
      return {
        left: 100,
        top: 200,
        width: 36,
        height: 36,
        right: 136,
        bottom: 236,
        x: 100,
        y: 200,
        toJSON() {},
      };
    },
  });
});

it('opens as one surface from the trigger, with the rows late and the trigger fading', async () => {
  const dispose = mount(
    () => Menu(Button(Text('Add')), Item('One'), Item('Two')) as never,
    document.body,
  );
  try {
    (document.querySelector('.bl-menu-trigger button') as HTMLElement).click();
    await Promise.resolve();
    const panel = document.querySelector('.bl-floating.bl-menu') as HTMLElement;
    expect(panel.classList.contains('bl-floating-morph')).toBe(true);
    const box = recorded.find((r) => r.target === panel)!;
    // The first rectangle is the trigger's, and it may be as narrow as it: the panel's floor goes with the box.
    expect(box.frames[0]).toMatchObject({
      left: '100px',
      top: '200px',
      width: '36px',
      height: '36px',
      minWidth: '0px',
    });
    expect(box.options.duration).toBe(340);
    const rows = recorded.find((r) =>
      (r.target as HTMLElement).classList.contains('bl-menu-list'),
    )!;
    expect(rows.frames.map((f) => [f.offset, f.opacity])).toEqual([
      [0, 0],
      [0.45, 0],
      [0.85, 1],
      [1, 1],
    ]);
    const trigger = recorded.find(
      (r) => r.target === document.querySelector('.bl-menu-trigger button'),
    )!;
    expect(trigger.frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(trigger.options.duration).toBeCloseTo(340 / 3);
  } finally {
    dispose();
  }
});

it('closes back to the trigger in 300ms and the trigger returns over the last third', async () => {
  const dispose = mount(() => Menu(Button(Text('Add')), Item('One')) as never, document.body);
  try {
    const button = document.querySelector('.bl-menu-trigger button') as HTMLElement;
    button.click();
    await Promise.resolve();
    recorded.length = 0;
    button.click();
    await Promise.resolve();
    const panel = document.querySelector('.bl-floating.bl-menu') as HTMLElement;
    const box = recorded.find((r) => r.target === panel)!;
    expect(box.options.duration).toBe(300);
    // Reversed: it ends on the trigger's rectangle.
    expect(box.frames[1]).toMatchObject({ width: '36px', height: '36px', minWidth: '0px' });
    const back = recorded.find((r) => r.target === button)!;
    expect(back.frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(back.options.delay).toBe(200);
  } finally {
    dispose();
  }
});
