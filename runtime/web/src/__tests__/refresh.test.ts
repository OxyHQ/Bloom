/** @jest-environment jsdom */
// `.refreshable({ refreshing, onRefresh, onPull })` on a VirtualList (`refresh.ts`): the list's own pull, a finger or a trackpad past the top of
// its scroller, told to the app's own indicator (`onPull`) or drawn by the standard disc; and `SVGIcon(…).trace(fraction)`, the outline a
// pull draws a logo in with.

import {
  $r,
  $signal,
  m$floatingContent,
  m$refreshable,
  m$trace,
  m$traceAccent,
  m$traceLoop,
  m$traceStroke,
  mount,
  SVGIcon,
  Text,
  VirtualList,
} from '../index';
import {
  DRAG_RATE,
  pullStretch,
  STRETCH_MAX,
  PULL_MAX,
  PULL_REST,
  pullDistance,
  pullProgress,
  pullRefreshes,
  WHEEL_END_MS,
} from '../refresh';
import {
  subpaths,
  TRACE_DASH,
  TRACE_DRAW_MS,
  TRACE_DROP,
  TRACE_FADE,
  TRACE_GROW,
  TRACE_HALO_FADE_MS,
  TRACE_HALO_MS,
  TRACE_LEG_MS,
  TRACE_RETURN_MS,
  TRACK_ALPHA,
  traceFrame,
} from '../svg-icon';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** `prefers-reduced-motion: reduce` while `on`. */
function reduceMotion(on: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: on && query.includes('reduce'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
}

function touch(target: Element, type: string, y?: number): Event {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'touches', { value: y === undefined ? [] : [{ clientY: y }] });
  target.dispatchEvent(event);
  return event;
}

/** A finger down at the top and dragged `travel` px down, then let go. */
function drag(list: Element, travel: number, lift = true): void {
  touch(list, 'touchstart', 100);
  for (let at = 10; at < travel; at += 10) touch(list, 'touchmove', 100 + at);
  touch(list, 'touchmove', 100 + travel);
  if (lift) touch(list, 'touchend');
}

function wheel(target: Element, deltaY: number): void {
  target.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }));
}

beforeEach(() => {
  reduceMotion(false);
  document.body.innerHTML = '<div id="pane" style="overflow-y: auto"><div id="root"></div></div>';
});

describe('the pull', () => {
  test('follows the finger at half its travel, up to its most', () => {
    expect(DRAG_RATE).toBe(0.5);
    expect(pullDistance(-20)).toBe(0);
    expect(pullDistance(64)).toBe(32);
    expect(pullDistance(10_000)).toBe(PULL_MAX);
  });

  test('is 0 to 1 to its threshold, and refreshes from it', () => {
    expect(pullProgress(0)).toBe(0);
    expect(pullProgress(PULL_REST / 2)).toBe(0.5);
    expect(pullProgress(PULL_REST)).toBe(1);
    expect(pullProgress(PULL_MAX)).toBe(1);
    expect(pullRefreshes(PULL_REST - 1)).toBe(false);
    expect(pullRefreshes(PULL_REST)).toBe(true);
  });
});

describe("an app's own indicator (onPull)", () => {
  function feed() {
    const told: number[] = [];
    const refreshes: number[] = [];
    const [refreshing, setRefreshing] = $signal(false);
    let list!: HTMLElement;
    mount(() => {
      list = m$refreshable(
        VirtualList(['a', 'b'], ({ item }) => Text(item)),
        $r(() => ({
          refreshing: refreshing(),
          onRefresh: () => refreshes.push(1),
          onPull: (progress: number) => told.push(progress),
        })),
      ) as HTMLElement;
      return list;
    }, document.getElementById('root')!);
    return { told, refreshes, setRefreshing, list: () => list };
  }

  test('is told nothing at the first frame, and the list draws nothing of its own', async () => {
    const { told, list } = feed();
    await settle();
    expect(told).toEqual([]);
    expect(list().querySelector('.bl-refresh-disc')).toBeNull();
    expect(list().querySelector('.bl-vlist-refresh')).toBeNull();
  });

  test("is told the pull's progress as the finger moves, 1 at the threshold", async () => {
    const { told, list } = feed();
    await settle();
    drag(list(), PULL_REST, false);
    expect(told[told.length - 1]).toBe(0.5);
    expect(told.every((p, i) => i === 0 || p >= (told[i - 1] as number))).toBe(true);
    touch(list(), 'touchmove', 100 + PULL_REST * 2);
    expect(told[told.length - 1]).toBe(1);
    expect(list().querySelector('.bl-refresh-disc')).toBeNull();
  });

  test('a release past the threshold refreshes: held at 1 until the app is refreshing, 0 from then on', async () => {
    const { told, refreshes, setRefreshing, list } = feed();
    await settle();
    drag(list(), PULL_REST * 2);
    expect(refreshes).toEqual([1]);
    expect(told[told.length - 1]).toBe(1);
    setRefreshing(true);
    await settle();
    expect(told[told.length - 1]).toBe(0);
    // While refreshing a pull does nothing.
    drag(list(), PULL_REST * 2);
    expect(refreshes).toEqual([1]);
    setRefreshing(false);
    await settle();
    expect(told[told.length - 1]).toBe(0);
  });

  test('a release short of the threshold does not refresh, and goes back to 0', async () => {
    reduceMotion(true);
    const { told, refreshes, list } = feed();
    await settle();
    drag(list(), PULL_REST * 2 - 20);
    expect(refreshes).toEqual([]);
    expect(told[told.length - 1]).toBe(0);
  });

  test('let go short, it eases back over frames', async () => {
    const { told, list } = feed();
    await settle();
    drag(list(), PULL_REST);
    const at = told.length;
    await settle(400);
    expect(told.length).toBeGreaterThan(at + 1);
    expect(told[told.length - 1]).toBe(0);
  });

  test("a trackpad's scroll up that starts at the top is a pull; it ends when the wheel stops", async () => {
    const { told, refreshes, list } = feed();
    await settle();
    for (let i = 0; i < 8; i++) wheel(list(), -20);
    expect(told[told.length - 1]).toBe(1);
    await settle(WHEEL_END_MS + 40);
    expect(refreshes).toEqual([1]);
  });

  test('a wheel gesture that started scrolling down never pulls', async () => {
    const { told, refreshes, list } = feed();
    await settle();
    wheel(list(), 30);
    for (let i = 0; i < 8; i++) wheel(list(), -20);
    await settle(WHEEL_END_MS + 40);
    expect(told).toEqual([]);
    expect(refreshes).toEqual([]);
  });
});

describe("the screen's top toolbar", () => {
  test('stretches with the pull as a rubber band: quick at first, then slower and slower, never past its most', () => {
    expect(pullStretch(0)).toBe(0);
    const a = pullStretch(16);
    const b = pullStretch(32) - pullStretch(16);
    expect(a).toBeGreaterThan(b);
    expect(pullStretch(PULL_MAX)).toBeLessThan(STRETCH_MAX);
    expect(pullStretch(10_000)).toBeCloseTo(STRETCH_MAX);
  });

  function screen() {
    document.body.innerHTML =
      '<div class="bl-top-toolbar-screen" id="screen"><div id="root"></div></div>';
    let list!: HTMLElement;
    mount(() => {
      list = m$refreshable(
        VirtualList(['a'], ({ item }) => Text(item)),
        $r(() => ({ refreshing: false, onRefresh: () => undefined, onPull: () => undefined })),
      ) as HTMLElement;
      return list;
    }, document.getElementById('root') as HTMLElement);
    return {
      list: () => list,
      stretch: () =>
        (document.getElementById('screen') as HTMLElement).style.getPropertyValue(
          '--bl-pull-stretch',
        ),
    };
  }

  test("is told the stretch while the app's own view draws the pull, and nothing once it is let go", async () => {
    reduceMotion(false);
    const { list, stretch } = screen();
    await settle();
    expect(stretch()).toBe('');
    drag(list(), PULL_REST * 2, false);
    expect(stretch()).toBe(`${Math.round(pullStretch(PULL_REST) * 10) / 10}px`);
    touch(list(), 'touchend');
    await settle(400);
    expect(stretch()).toBe('');
  });

  test('stays still under reduced motion', async () => {
    reduceMotion(true);
    const { list, stretch } = screen();
    await settle();
    drag(list(), PULL_REST * 2, false);
    expect(stretch()).toBe('');
    touch(list(), 'touchend');
  });
});

describe('the standard indicator', () => {
  function feed(floating = false) {
    const refreshes: number[] = [];
    const [refreshing, setRefreshing] = $signal(false);
    let list!: HTMLElement;
    mount(() => {
      let view = VirtualList(['a'], ({ item }) => Text(item));
      if (floating) view = m$floatingContent(view, Text('pill'));
      list = m$refreshable(
        view,
        $r(() => ({ refreshing: refreshing(), onRefresh: () => refreshes.push(1) })),
      ) as HTMLElement;
      return list;
    }, document.getElementById('root')!);
    return { refreshes, setRefreshing, list: () => list };
  }

  test("is a disc on a line at the list's top that comes down with the pull and turns with it", async () => {
    const { list } = feed();
    await settle();
    expect(list().querySelector('.bl-vlist-refresh')).toBeNull();
    drag(list(), PULL_REST, false);
    const line = list().firstElementChild as HTMLElement;
    expect(line.className).toBe('bl-vlist-refresh');
    const disc = line.querySelector('.bl-refresh-disc') as HTMLElement;
    expect(disc.style.transform).toBe('translateY(-8px) scale(0.7)');
    expect((disc.firstElementChild as SVGElement).style.transform).toBe('rotate(54deg)');
  });

  test('spins at its rest while refreshing, and is gone after', async () => {
    reduceMotion(true);
    const { refreshes, setRefreshing, list } = feed();
    await settle();
    drag(list(), PULL_REST * 2);
    expect(refreshes).toEqual([1]);
    setRefreshing(true);
    await settle();
    const disc = list().querySelector('.bl-refresh-disc') as HTMLElement;
    expect(disc.style.transform).toBe(`translateY(${PULL_REST - 40}px) scale(1)`);
    expect(disc.querySelector('.bl-spinner')).not.toBeNull();
    setRefreshing(false);
    await settle();
    expect(list().querySelector('.bl-refresh-disc')).toBeNull();
    expect(list().querySelector('.bl-vlist-refresh')).toBeNull();
  });

  test('under reduced motion it fades in with the pull instead of turning', async () => {
    reduceMotion(true);
    const { list } = feed();
    await settle();
    drag(list(), PULL_REST, false);
    const disc = list().querySelector('.bl-refresh-disc') as HTMLElement;
    expect(disc.style.opacity).toBe('0.65');
    expect((disc.firstElementChild as SVGElement).style.transform).toBe('');
  });

  test("leaves the app's floating view where it is", async () => {
    reduceMotion(true);
    const { list } = feed(true);
    await settle();
    drag(list(), PULL_REST, false);
    const line = list().querySelector('.bl-vlist-floating') as HTMLElement;
    expect(line.querySelector('.bl-refresh-disc')).toBeNull();
    expect(line.textContent).toBe('pill');
    touch(list(), 'touchend');
    expect(list().querySelector('.bl-vlist-refresh')).toBeNull();
  });
});

describe('SVGIcon(…) as a pull to refresh indicator', () => {
  // Mention's mark: its dot, then the letter from a relative move after the dot's close.
  const MARK =
    'M60.31,69.05c-.38,1.28-.28,3.27,1.23,4.4Zm-25.68-15.26c-.55-2.36,.03-3.77,.36-5.19Z';
  const STROKE = 'M4,70 L40,4 L30,66 Z';

  test('cuts a path into its outlines, each starting with an absolute move', () => {
    expect(subpaths(MARK)).toEqual([
      'M60.31,69.05c-0.38,1.28,-0.28,3.27,1.23,4.4Z',
      'M34.63,53.79c-0.55,-2.36,0.03,-3.77,0.36,-5.19Z',
    ]);
    expect(subpaths('M0 0 10 0 10 10z')).toEqual(['M0,0L10,0L10,10Z']);
    expect(subpaths('m1 1 2 2zm3 0h1v1z')).toEqual(['M1,1l2,2Z', 'M4,1h1v1Z']);
    expect(subpaths('not a path')).toEqual(['not a path']);
  });

  test('at rest, and at the first frame, it is the mark', () => {
    expect(traceFrame({ kind: 'rest' }, 0)).toEqual({
      mark: 1,
      track: 0,
      dash: null,
      drop: 0,
      scale: 1,
      halo: 0,
    });
  });

  test('pulled, the mark gives way to its track, then a dash runs from the start and leaves the end at the threshold', () => {
    const at = (progress: number) => traceFrame({ kind: 'pull', progress }, 0);
    expect(at(TRACE_FADE / 2)).toMatchObject({ mark: 0.5, track: 0.5, dash: null });
    expect(at(TRACE_FADE)).toMatchObject({ mark: 0, track: 1, dash: null });
    const early = at(0.3)?.dash as [number, number];
    expect(early[0]).toBe(0);
    expect(early[1]).toBeGreaterThan(0);
    const middle = at(0.6)?.dash as [number, number];
    expect(middle[1] - middle[0]).toBeCloseTo(TRACE_DASH);
    expect(at(0.99).dash).not.toBeNull();
    expect(at(1)).toMatchObject({ dash: null, drop: TRACE_DROP, scale: 1 + TRACE_GROW });
  });

  test('refreshing, the dash runs back from the end, then on again, a leg a second', () => {
    const at = (t: number) => traceFrame({ kind: 'loop', at: 0, from: 1 }, t);
    expect(at(0)).toMatchObject({ mark: 0, track: 1, dash: null, drop: TRACE_DROP });
    const back = at(TRACE_LEG_MS / 2).dash as [number, number];
    expect((back[0] + back[1]) / 2).toBeCloseTo(0.5, 1);
    expect(at(TRACE_RETURN_MS)).toMatchObject({ drop: 0, scale: 1 });
    const first = at(TRACE_LEG_MS * 0.25).dash as [number, number];
    const again = at(TRACE_LEG_MS * 1.25).dash as [number, number];
    expect(first[0]).toBeGreaterThan(again[0]);
  });

  test('done, the stroke is drawn in whole, then the mark is back with its halo, which fades', () => {
    const at = (t: number) => traceFrame({ kind: 'done', at: 0 }, t);
    expect((at(TRACE_DRAW_MS / 2).dash as [number, number])[1]).toBeGreaterThan(0.5);
    expect(at(TRACE_DRAW_MS + 200)).toMatchObject({ mark: 1, track: 0, halo: 1 });
    expect(at(TRACE_DRAW_MS + TRACE_HALO_MS + TRACE_HALO_FADE_MS)).toMatchObject({
      mark: 1,
      halo: 0,
    });
  });

  test('under reduced motion nothing runs along it: it fades with the pull, stays light while refreshing, and its halo fades', () => {
    expect(traceFrame({ kind: 'pull', progress: 1 }, 0, true)).toEqual({
      mark: TRACK_ALPHA,
      track: 0,
      dash: null,
      drop: 0,
      scale: 1,
      halo: 0,
    });
    expect(traceFrame({ kind: 'loop', at: 0, from: 1 }, 500, true)).toMatchObject({
      mark: TRACK_ALPHA,
      dash: null,
    });
    expect(traceFrame({ kind: 'done', at: 0 }, 0, true)).toMatchObject({ mark: 1, halo: 1 });
  });

  test('the DOM draws the frame: nothing at the first frame, then the track and the dash along the stroke', async () => {
    const [progress, setProgress] = $signal<number | undefined>(undefined);
    const [looping, setLooping] = $signal(false);
    let svg!: SVGSVGElement;
    mount(() => {
      const icon = m$traceAccent(
        m$traceStroke(
          m$traceLoop(m$trace(SVGIcon(MARK, '0 0 67.65 74.16'), $r(progress)), $r(looping)),
          STROKE,
          7,
        ),
        'tertiary',
      );
      svg = icon as unknown as SVGSVGElement;
      return icon as unknown as HTMLElement;
    }, document.getElementById('root') as HTMLElement);
    expect(svg.querySelector('.bl-svg-track')).toBeNull();
    setProgress(0.6);
    await settle();
    const track = svg.querySelector('.bl-svg-track') as SVGGElement;
    expect(track.getAttribute('stroke-width')).toBe('7');
    expect(track.style.opacity).toBe(String(TRACK_ALPHA));
    expect(
      (svg.querySelector(':scope > path:not([fill="none"])') as SVGPathElement).style.opacity,
    ).toBe('0');
    const dash = svg.querySelector('.bl-svg-trace > path') as SVGPathElement;
    expect(dash.style.display).toBe('');
    expect(dash.getAttribute('stroke-dasharray')).toMatch(/^0\.16 2$/);
    expect(svg.style.transform).toBe('scale(1.15)');
    setLooping(true);
    await settle();
    setLooping(false);
    await settle();
    const halo = svg.querySelector(':scope > path[fill="none"]') as SVGPathElement;
    expect(halo.getAttribute('stroke')).toBe('var(--tertiary)');
  });
});
