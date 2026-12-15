/** @jest-environment jsdom */
// `Text(…).contentTransition(.numeric, value)` on the DOM: which characters roll, which way, that the first text and reduced
// motion set the text as it is, and that assistive tech reads the whole text once.

import { rollPlan, rollsUp } from '../content-transition';
import { $r, $signal, m$contentTransition, mount, Text } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

type Played = { keyframes: Keyframe[]; element: Element };
let played: Played[] = [];
const animate = HTMLElement.prototype.animate;

beforeEach(() => {
  played = [];
  HTMLElement.prototype.animate = function (this: HTMLElement, keyframes: Keyframe[]) {
    played.push({ keyframes, element: this });
    return { onfinish: null } as unknown as Animation;
  } as never;
});
afterEach(() => {
  HTMLElement.prototype.animate = animate;
  delete (globalThis as { matchMedia?: unknown }).matchMedia;
});

function price(mode: string, initialText = '$0.4908', initialValue = 0.4908) {
  const [text, setText] = $signal(initialText);
  const [value, setValue] = $signal(initialValue);
  const host = document.createElement('div');
  document.body.appendChild(host);
  let e!: HTMLElement;
  const dispose = mount(
    (() => {
      e = m$contentTransition(
        Text($r(() => text())),
        mode,
        $r(() => value()),
      ) as HTMLElement;
      return e;
    }) as never,
    host,
  );
  const set = (t: string, v: number) => {
    setValue(v);
    setText(t);
  };
  return { e, set, dispose: () => (dispose(), host.remove()) };
}

const glyphs = (e: HTMLElement) =>
  [...e.querySelectorAll('.bl-roll-slot')].map((s) =>
    [...s.children].map((g) => g.textContent).join('|'),
  );

describe('contentTransition', () => {
  it('aligns the prefix from the start and number places from the end', () => {
    expect(rollPlan('$0.4908', '$0.4912', 'numeric')).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(rollPlan('$9.99', '$10.01', 'numeric')).toEqual([
      true,
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(rollPlan('US$9', 'US$19', 'numeric')).toEqual([true, true, true, false, true]);
    expect(rollPlan('₹٩', '₹١٩', 'numeric')).toEqual([true, false, true]);
    expect(rollPlan('9 €', '19 €', 'numeric')).toEqual([false, true, true, true]);
    expect(rollPlan('$5', '€15', 'numeric')).toEqual([false, false, true]);
    expect(rollPlan('12', '13', 'roll')).toEqual([false, false]);
    expect(rollsUp(1, 2)).toBe(true);
    expect(rollsUp(2, 1)).toBe(false);
    expect(rollsUp(undefined, 1)).toBe(true);
  });

  it('keeps one currency symbol in its own slot as the price grows and shrinks', async () => {
    const { e, set, dispose } = price('numeric', '$5.99', 5.99);
    try {
      const symbol = e.querySelector('.bl-roll-glyph');
      set('$57.50', 57.5);
      await settle();
      expect(glyphs(e)).toEqual(['$', '5', '5|7', '.', '9|5', '9|0']);
      expect(e.querySelector('.bl-roll-glyph')).toBe(symbol);
      set('$5.99', 5.99);
      await settle();
      expect(e.querySelector('.bl-roll-glyph')).toBe(symbol);
      expect(played.some(({ element }) => element.textContent === '$')).toBe(false);
      expect(e.querySelector('.bl-sr-only')?.textContent).toBe('$5.99');
    } finally {
      dispose();
    }
  });

  it('sets the first text as it is, then rolls each character that changed, up when the value rose', async () => {
    const { e, set, dispose } = price('numeric');
    try {
      expect(glyphs(e)).toEqual(['$', '0', '.', '4', '9', '0', '8']);
      expect(played).toHaveLength(0);
      // Read once, whole, by assistive tech; the slots are hidden from it.
      expect(e.querySelector('.bl-sr-only')!.textContent).toBe('$0.4908');
      expect(e.querySelector('.bl-roll-text')!.getAttribute('aria-hidden')).toBe('true');
      set('$0.4912', 0.4912);
      await settle();
      expect(e.querySelector('.bl-sr-only')!.textContent).toBe('$0.4912');
      // The last two slots hold the old character leaving and the new one arriving.
      expect(glyphs(e)).toEqual(['$', '0', '.', '4', '9', '0|1', '8|2']);
      const incoming = played.filter((p) => p.keyframes[0]!.opacity === 0);
      expect(incoming).toHaveLength(2);
      expect(incoming[0]!.keyframes[0]!.translate).toBe('0 100%');
      played = [];
      set('$0.4899', 0.4899);
      await settle();
      const down = played.filter((p) => p.keyframes[0]!.opacity === 0);
      expect(down[0]!.keyframes[0]!.translate).toBe('0 -100%');
    } finally {
      dispose();
    }
  });

  it('rolls the whole text as one with .roll', async () => {
    const { e, set, dispose } = price('roll');
    try {
      expect(glyphs(e)).toEqual(['$0.4908']);
      set('$0.4912', 0.4912);
      await settle();
      expect(glyphs(e)).toEqual(['$0.4908|$0.4912']);
    } finally {
      dispose();
    }
  });

  it('sets the text at once under reduced motion', async () => {
    (globalThis as { matchMedia?: unknown }).matchMedia = (q: string) => ({
      matches: q.includes('reduce'),
    });
    const { e, set, dispose } = price('numeric');
    try {
      set('$0.4912', 0.4912);
      await settle();
      expect(played).toHaveLength(0);
      expect(glyphs(e)).toEqual(['$', '0', '.', '4', '9', '1', '2']);
    } finally {
      dispose();
    }
  });
});
