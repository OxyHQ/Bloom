/** @jest-environment jsdom */
// The underline Tabs' indicator: the chosen tab's label wide, under it, sliding (a transform) and changing width as the choice moves,
// at once under reduced motion. jsdom lays nothing out, so each tab says its own place and width.

import { indicatorGlide } from '../app-nodes';
import { $r, $signal, m$separator, m$style, mount, TabItem, Tabs } from '../index';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Each tab's place in the row and its width (`offsetLeft`, `offsetWidth`): 10 of padding at each side, 4 between tabs. */
function layOut(tabs: readonly HTMLElement[], widths: readonly number[]): void {
  let left = 0;
  tabs.forEach((tab, i) => {
    const width = widths[i]!;
    Object.defineProperty(tab, 'offsetLeft', { configurable: true, value: left });
    Object.defineProperty(tab, 'offsetWidth', { configurable: true, value: width });
    tab.style.paddingLeft = '10px';
    tab.style.paddingRight = '10px';
    left += width + 4;
  });
}

let animations: { target: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions }[];
let reduced: boolean;

beforeEach(() => {
  animations = [];
  reduced = false;
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = function (
    this: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    animations.push({ target: this, keyframes, options });
    return { playState: 'finished', cancel: () => {} } as unknown as Animation;
  };
  (globalThis as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({
    matches: query.includes('reduce') && reduced,
  });
  document.body.innerHTML = '';
});

afterEach(() => {
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
});

async function strip() {
  const [chosen, choose] = $signal('posts');
  const host = document.createElement('div');
  document.body.appendChild(host);
  const dispose = mount(
    (() =>
      m$style(
        Tabs(
          [$r(() => chosen()) as never, choose as never],
          TabItem('posts', 'Posts'),
          TabItem('replies', 'Replies'),
          TabItem('media', 'Media'),
        ),
        'underline',
      )) as never,
    host,
  );
  const tabs = [...host.querySelectorAll<HTMLElement>('.bl-tabitem')];
  // Posts 57 wide (a 37 label), Replies 70 (50), Media 60 (40).
  layOut(tabs, [57, 70, 60]);
  await settle();
  // The strip is laid out: the ResizeObserver's first notice in a browser, `style` in a test.
  choose('posts');
  const indicator = host.querySelector<HTMLElement>('.bl-tabs-indicator')!;
  return { host, tabs, indicator, choose, dispose };
}

describe('the underline indicator', () => {
  it('is the chosen label wide, under it, in the row that scrolls the tabs', async () => {
    const { host, indicator, dispose } = await strip();
    try {
      // In the box that scrolls, beside the row of tabs (one cell), not in a tab: it scrolls with them and takes no room.
      expect(indicator.parentElement?.classList.contains('bl-tabs-scroll')).toBe(true);
      expect(host.querySelector('.bl-tabs-row')?.getAttribute('role')).toBe('tablist');
      expect(indicator.getAttribute('aria-hidden')).toBe('true');
      // Posts: its label is 57 - 20 = 37, the indicator 37 wide from 10.
      expect(indicator.style.width).toBe('37px');
      expect(indicator.style.transform).toBe('translateX(10px)');
    } finally {
      dispose();
    }
  });

  it('centres a selected tab within the strip without moving an enclosing Deck', async () => {
    const { host, tabs, choose, dispose } = await strip();
    try {
      const scroller = host.querySelector<HTMLElement>('.bl-tabs-scroll');
      const selected = tabs[1];
      if (!scroller || !selected) throw new Error('No tab strip');
      Object.defineProperties(scroller, {
        clientWidth: { value: 120 },
        scrollWidth: { value: 195 },
      });
      selected.scrollIntoView = jest.fn();
      choose('replies');
      await settle();
      expect(scroller.scrollLeft).toBe(36);
      expect(selected.scrollIntoView).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });

  it('slides to the tab chosen next and takes its width there, on the compositor', async () => {
    const { indicator, choose, dispose } = await strip();
    try {
      choose('media');
      await settle();
      // Media starts at 57 + 4 + 70 + 4 = 135: its label (40) from 145, the indicator 40 wide from 145.
      expect(indicator.style.width).toBe('40px');
      expect(indicator.style.transform).toBe('translateX(145px)');
      const slide = animations.find((a) => a.target === indicator);
      expect(slide).toBeDefined();
      // A transform only: from under Posts, in Posts' width (a scale of this one's), to its place, sampled along the two edges' curves.
      expect(slide!.keyframes[0]).toEqual({
        transform: 'translateX(10px) scaleX(0.925)',
        offset: 0,
      });
      expect(slide!.keyframes.at(-1)).toEqual({
        transform: 'translateX(145px) scaleX(1)',
        offset: 1,
      });
      expect(
        slide!.keyframes.every((k) =>
          Object.keys(k).every((p) => p === 'transform' || p === 'offset'),
        ),
      ).toBe(true);
      // 250ms and a millisecond for every 10px its centre travels (28.5 to 165).
      expect(slide!.options.duration).toBeCloseTo(263.65, 1);
      // Back to Replies (its 50 label): 50 wide from 61 + 10.
      choose('replies');
      await settle();
      expect(indicator.style.width).toBe('50px');
      expect(indicator.style.transform).toBe('translateX(71px)');
    } finally {
      dispose();
    }
  });

  it("glides as Material's does: the leading edge ahead, the trailing one behind, longer for a far tab, capped", () => {
    const near = indicatorGlide({ x: 0, width: 20 }, { x: 60, width: 20 });
    const far = indicatorGlide({ x: 0, width: 20 }, { x: 3000, width: 20 });
    expect(near.duration).toBe(256);
    expect(far.duration).toBe(400);
    // A quarter of the way, going right: the right edge has gone farther than the left one, so the indicator is stretched.
    const quarter = near.frames[6]!.transform as string;
    const [, x, scale] = /translateX\(([-\d.]+)px\) scaleX\(([-\d.]+)\)/.exec(quarter)!.map(Number);
    expect(scale).toBeGreaterThan(1);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(60);
  });

  it('moves at once under reduced motion', async () => {
    const { indicator, choose, dispose } = await strip();
    try {
      reduced = true;
      choose('replies');
      await settle();
      expect(indicator.style.transform).toBe('translateX(71px)');
      expect(animations.filter((a) => a.target === indicator)).toHaveLength(0);
    } finally {
      dispose();
    }
  });

  it('is drawn by the underline style only', async () => {
    const [chosen, choose] = $signal('a');
    const host = document.createElement('div');
    document.body.appendChild(host);
    const dispose = mount(
      (() =>
        m$style(
          Tabs(
            [$r(() => chosen()) as never, choose as never],
            TabItem('a', 'All'),
            TabItem('b', 'Unread'),
          ),
          'pill',
        )) as never,
      host,
    );
    try {
      await settle();
      expect(host.querySelector('.bl-tabs')?.classList.contains('bl-tabs-underline')).toBe(false);
      expect(host.querySelector<HTMLElement>('.bl-tabs-indicator')?.style.width).toBe('');
    } finally {
      dispose();
    }
  });
});

describe('the baseline', () => {
  it('is drawn by an underline strip, and dropped with .separator(.none) for a row that draws the rule itself', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const [chosen, choose] = $signal('a');
    const [rule, setRule] = $signal('none');
    const dispose = mount(
      (() =>
        m$separator(
          m$style(
            Tabs([$r(() => chosen()) as never, choose as never], TabItem('a', 'A')),
            'underline',
          ),
          $r(() => rule()),
        )) as never,
      host,
    );
    try {
      const strip = host.querySelector<HTMLElement>('.bl-tabs')!;
      expect(strip.classList.contains('bl-tabs-underline')).toBe(true);
      expect(strip.classList.contains('bl-tabs-bare')).toBe(true);
      setRule('line');
      await settle();
      expect(strip.classList.contains('bl-tabs-bare')).toBe(false);
    } finally {
      dispose();
    }
  });
});
