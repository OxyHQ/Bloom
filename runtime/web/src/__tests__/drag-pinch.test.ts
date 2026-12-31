/** @jest-environment jsdom */
// `.drag`, `.onDragEnded`, `.pinch`, `.onPinchEnded` and the point of `.onDoubleTap` on the DOM (`gestures.ts`): what each is told as
// the pointers move and where they let go, the click a drag ends with, and what the browser keeps of a touch (`touch-action`). jsdom
// has no layout: the views' boxes are stubbed where a point is read; the feel of a drag is checked on a device.

import {
  m$drag,
  m$mouseDrags,
  m$onDragEnded,
  m$onPinchBegan,
  m$onPinchEnded,
  m$onShake,
  m$pinch,
  SHAKE_THRESHOLD,
  shaken,
  turnBetween,
} from '../gestures';
import { m$onDoubleTap, m$onPress, m$onTap } from '../modifiers';
import { mount } from '../core';
import { Text, VStack } from '../nodes';
import { $signal } from '../reactive';

// jsdom has no PointerEvent: a mouse event with a pointer's id, kind and primacy stands in.
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly isPrimary: boolean;
  readonly pointerType: string;
  constructor(
    type: string,
    init: MouseEventInit & { pointerId?: number; isPrimary?: boolean; pointerType?: string },
  ) {
    super(type, { bubbles: true, cancelable: true, ...init });
    this.pointerId = init.pointerId ?? 1;
    this.isPrimary = init.isPrimary ?? true;
    this.pointerType = init.pointerType ?? 'touch';
  }
}

function mounted(build: () => unknown): { view: HTMLElement; dispose: () => void } {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(build as never, host);
  return {
    view: host.firstElementChild as HTMLElement,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

/** A pointer event at (x, y), `ms` after the last. */
function pointer(
  target: EventTarget,
  type: string,
  x: number,
  y: number,
  init: { pointerId?: number; pointerType?: string; ms?: number } = {},
): void {
  jest.advanceTimersByTime(init.ms ?? 16);
  target.dispatchEvent(
    new TestPointerEvent(type, {
      clientX: x,
      clientY: y,
      pointerId: init.pointerId,
      pointerType: init.pointerType,
    }),
  );
}

beforeEach(() => jest.useFakeTimers({ now: 1000 }));
afterEach(() => jest.useRealTimers());

describe('drag', () => {
  it('tells how far the finger went and how fast, along its axis, and where it let go', () => {
    const changes: (readonly number[])[] = [];
    const ends: (readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$onDragEnded(
        m$drag(VStack(Text('card')), 'horizontal', (d: readonly number[]) => changes.push(d)),
        (d: readonly number[]) => ends.push(d),
      ),
    );
    pointer(view, 'pointerdown', 10, 10);
    // Inside the touch's slop: nothing yet.
    pointer(document, 'pointermove', 15, 11);
    expect(changes).toEqual([]);
    pointer(document, 'pointermove', 30, 12, { ms: 20 });
    pointer(document, 'pointermove', 60, 14, { ms: 20 });
    expect(changes.at(-1)?.slice(0, 2)).toEqual([50, 0]);
    // 50 px in the last 100 ms (10 at the press, 60 now, 56 ms apart): 893 px a second; the other axis reads 0.
    expect(changes.at(-1)?.[2]).toBeCloseTo(892.86, 1);
    expect(changes.at(-1)?.[3]).toBe(0);
    pointer(document, 'pointerup', 60, 14, { ms: 10 });
    expect(ends).toHaveLength(1);
    expect(ends[0]?.slice(0, 2)).toEqual([50, 0]);
    expect(ends[0]?.[2]).toBeGreaterThan(0);
    dispose();
  });

  it('tells where the finger went down, from the view’s top leading corner, on any axis', () => {
    const changes: (readonly number[])[] = [];
    const ends: (readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$onDragEnded(
        m$drag(VStack(Text('canvas')), 'vertical', (d: readonly number[]) => changes.push(d)),
        (d: readonly number[]) => ends.push(d),
      ),
    );
    view.getBoundingClientRect = () => ({ left: 20, top: 100 }) as DOMRect;
    pointer(view, 'pointerdown', 50, 130);
    pointer(document, 'pointermove', 52, 160);
    expect(changes.at(-1)?.slice(4)).toEqual([30, 30]);
    expect(changes.at(-1)?.slice(0, 2)).toEqual([0, 30]);
    pointer(document, 'pointerup', 52, 160);
    expect(ends[0]?.slice(4)).toEqual([30, 30]);
    dispose();
  });

  it('leaves a move across its axis to the scroll', () => {
    const changes: unknown[] = [];
    const { view, dispose } = mounted(() =>
      m$drag(VStack(Text('card')), 'horizontal', (d: unknown) => changes.push(d)),
    );
    pointer(view, 'pointerdown', 10, 10);
    pointer(document, 'pointermove', 12, 30);
    pointer(document, 'pointermove', 60, 40);
    expect(changes).toEqual([]);
    pointer(document, 'pointerup', 60, 40);
    dispose();
  });

  it('keeps the click it ends with from the view’s press, and a still tap presses', () => {
    const press = jest.fn();
    const { view, dispose } = mounted(() =>
      m$drag(m$onPress(VStack(Text('card')), press), () => {}),
    );
    pointer(view, 'pointerdown', 10, 10, { pointerType: 'mouse' });
    pointer(document, 'pointermove', 40, 10, { pointerType: 'mouse' });
    pointer(document, 'pointerup', 40, 10, { pointerType: 'mouse' });
    view.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(press).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    pointer(view, 'pointerdown', 10, 10, { pointerType: 'mouse' });
    pointer(document, 'pointerup', 10, 10, { pointerType: 'mouse' });
    view.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(press).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('leaves a mouse its click and its text under .mouseDrags(false), and still drags under a finger', () => {
    const changes: (readonly number[])[] = [];
    const press = jest.fn();
    const { view, dispose } = mounted(() =>
      m$mouseDrags(
        m$drag(m$onPress(VStack(Text('row')), press), 'horizontal', (d: readonly number[]) =>
          changes.push(d),
        ),
        false,
      ),
    );
    // A mouse's text stays selectable: no drag takes it.
    expect(view.style.userSelect).toBe('');
    pointer(view, 'pointerdown', 10, 10, { pointerType: 'mouse' });
    pointer(document, 'pointermove', 60, 10, { pointerType: 'mouse' });
    pointer(document, 'pointerup', 60, 10, { pointerType: 'mouse' });
    expect(changes).toEqual([]);
    // Its click is the view's press, never swallowed as a drag's.
    view.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(press).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    pointer(view, 'pointerdown', 10, 10);
    pointer(document, 'pointermove', 60, 10);
    expect(changes.at(-1)?.slice(0, 2)).toEqual([50, 0]);
    pointer(document, 'pointerup', 60, 10);
    dispose();
  });

  it('ends at no speed where the browser cancels it', () => {
    const ends: (readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$onDragEnded(
        m$drag(VStack(Text('card')), () => {}),
        (d: readonly number[]) => ends.push(d),
      ),
    );
    pointer(view, 'pointerdown', 0, 0);
    pointer(document, 'pointermove', 0, 40);
    pointer(document, 'pointercancel', 0, 40);
    expect(ends).toEqual([[0, 40, 0, 0, 0, 0]]);
    dispose();
  });

  it('keeps the scroll the view does not move along, and the axis can change', async () => {
    const [axis, setAxis] = $signal<string>('horizontal');
    const { view, dispose } = mounted(() => m$drag(VStack(Text('card')), axis, () => {}));
    expect(view.style.touchAction).toBe('pan-y');
    setAxis('vertical');
    jest.runOnlyPendingTimers();
    await Promise.resolve();
    expect(view.style.touchAction).toBe('pan-x');
    dispose();
    const both = mounted(() => m$drag(VStack(Text('card')), () => {}));
    expect(both.view.style.touchAction).toBe('none');
    expect(both.view.style.userSelect).toBe('none');
    both.dispose();
  });
});

describe('pinch', () => {
  it('reports the current local midpoint once before scaling and resets after cancellation', () => {
    const events: (readonly [string, ...number[]])[] = [];
    const { view, dispose } = mounted(() =>
      m$onPinchBegan(
        m$onPinchEnded(
          m$pinch(VStack(Text('map')), (p) => events.push(['change', ...p])),
          (p) => events.push(['end', ...p]),
        ),
        (p) => events.push(['start', ...p]),
      ),
    );
    const bounds = jest.fn(() => ({ left: 10.5, top: 100 }) as DOMRect);
    view.getBoundingClientRect = bounds;
    pointer(view, 'pointerdown', 20, 110);
    pointer(document, 'pointermove', 40, 130);
    expect(events).toEqual([]);
    pointer(view, 'pointerdown', 100, 150, { pointerId: 2 });
    expect(events).toEqual([['start', 59.5, 40]]);
    pointer(document, 'pointermove', 160, 170, { pointerId: 2 });
    pointer(document, 'pointermove', 220, 190, { pointerId: 2 });
    pointer(document, 'pointercancel', 220, 190, { pointerId: 2 });
    expect(events).toEqual([
      ['start', 59.5, 40],
      ['change', 2, expect.any(Number), 0],
      ['change', 3, expect.any(Number), 0],
      ['end', 3, expect.any(Number), 0],
    ]);
    expect(bounds).toHaveBeenCalledTimes(1);
    pointer(view, 'pointerdown', 120, 170, { pointerId: 3 });
    expect(events[events.length - 1]).toEqual(['start', 69.5, 50]);
    dispose();
  });

  it('uses the first Ctrl-wheel point until rest, independently of scale updates', () => {
    const events: (string | readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$pinch(
        m$onPinchBegan(VStack(Text('map')), (p) => events.push(p)),
        () => events.push('pinch'),
      ),
    );
    view.getBoundingClientRect = () => ({ left: 25, top: 75 }) as DOMRect;
    const wheel = (clientX: number) =>
      view.dispatchEvent(
        new WheelEvent('wheel', { ctrlKey: true, clientX, clientY: 90, deltaY: -1 }),
      );
    wheel(65);
    jest.advanceTimersByTime(100);
    wheel(80);
    expect(events).toEqual([[40, 15], 'pinch', 'pinch']);
    jest.advanceTimersByTime(151);
    wheel(120);
    expect(events.slice(-2)).toEqual([[95, 15], 'pinch']);
    dispose();
  });

  it('can observe only the start and ignores disabled views and ordinary scrolling', () => {
    const origins: (readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$onPinchBegan(VStack(Text('map')), (point) => origins.push(point)),
    );
    expect(view.style.touchAction).toBe('pan-x pan-y');
    const wheel = () => new WheelEvent('wheel', { ctrlKey: true, clientX: 7, clientY: 8 });
    view.dispatchEvent(new WheelEvent('wheel', { deltaY: -100 }));
    view.setAttribute('aria-disabled', 'true');
    view.dispatchEvent(wheel());
    expect(origins).toEqual([]);
    view.removeAttribute('aria-disabled');
    view.dispatchEvent(wheel());
    expect(origins).toEqual([[7, 8]]);
    dispose();
  });

  it('ends pending wheel input before touch takes over, without ending the touch on timeout', () => {
    const events: string[] = [];
    const { view, dispose } = mounted(() =>
      m$onPinchEnded(
        m$onPinchBegan(VStack(Text('map')), () => events.push('start')),
        () => events.push('end'),
      ),
    );
    view.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -4 }));
    pointer(view, 'pointerdown', 50, 20);
    pointer(view, 'pointerdown', 120, 40, { pointerId: 2 });
    expect(events).toEqual(['start', 'end', 'start']);
    jest.advanceTimersByTime(151);
    expect(events).toHaveLength(3);
    pointer(document, 'pointerup', 160, 40, { pointerId: 2 });
    expect(events).toEqual(['start', 'end', 'start', 'end']);
    dispose();
  });

  it('tells the fingers’ spread as a factor of where it began, and ends when one lets go', () => {
    const scales: (readonly number[])[] = [];
    const ends: (readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$onPinchEnded(
        m$pinch(VStack(Text('photo')), (p: readonly number[]) => scales.push(p)),
        (p: readonly number[]) => ends.push(p),
      ),
    );
    expect(view.style.touchAction).toBe('pan-x pan-y');
    pointer(view, 'pointerdown', 100, 100, { pointerId: 1 });
    pointer(view, 'pointerdown', 200, 100, { pointerId: 2 });
    pointer(document, 'pointermove', 300, 100, { pointerId: 2, ms: 50 });
    expect(scales.at(-1)?.[0]).toBe(2);
    // From 1 to 2 in 50 ms: 20 a second.
    expect(scales.at(-1)?.[1]).toBeCloseTo(20, 5);
    pointer(document, 'pointerup', 300, 100, { pointerId: 2 });
    expect(ends).toHaveLength(1);
    expect(ends[0]?.[0]).toBe(2);
    pointer(document, 'pointerup', 100, 100, { pointerId: 1 });
    expect(ends).toHaveLength(1);
    dispose();
  });

  it('tells the two fingers’ turn since it began, clockwise in degrees, past half a circle', () => {
    const turns: number[] = [];
    const ends: number[] = [];
    const { view, dispose } = mounted(() =>
      m$onPinchEnded(
        m$pinch(VStack(Text('sticker')), (p: readonly number[]) => turns.push(p[2] ?? Number.NaN)),
        (p: readonly number[]) => ends.push(p[2] ?? Number.NaN),
      ),
    );
    pointer(view, 'pointerdown', 100, 100, { pointerId: 1 });
    pointer(view, 'pointerdown', 200, 100, { pointerId: 2 });
    // The second finger to straight below the first: a quarter turn clockwise (the screen's y grows down).
    pointer(document, 'pointermove', 100, 200, { pointerId: 2 });
    expect(turns.at(-1)).toBeCloseTo(90, 5);
    // On to its left, then above: half a circle, then three quarters, never wrapping to -90.
    pointer(document, 'pointermove', 0, 100, { pointerId: 2 });
    expect(turns.at(-1)).toBeCloseTo(180, 5);
    pointer(document, 'pointermove', 100, 0, { pointerId: 2 });
    expect(turns.at(-1)).toBeCloseTo(270, 5);
    pointer(document, 'pointerup', 100, 0, { pointerId: 2 });
    expect(ends[0]).toBeCloseTo(270, 5);
    dispose();
  });

  it('measures a turn the short way round', () => {
    expect(turnBetween(170, -170)).toBeCloseTo(20, 5);
    expect(turnBetween(-170, 170)).toBeCloseTo(-20, 5);
    expect(turnBetween(10, 40)).toBeCloseTo(30, 5);
  });

  it('takes a trackpad’s pinch (a wheel with Ctrl) and ends it once it rests', () => {
    const scales: number[] = [];
    const ends: number[] = [];
    const { view, dispose } = mounted(() =>
      m$onPinchEnded(
        m$pinch(VStack(Text('photo')), (p: readonly number[]) => scales.push(p[0] ?? 0)),
        (p: readonly number[]) => ends.push(p[0] ?? 0),
      ),
    );
    const wheel = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, cancelable: true });
    view.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(scales[0]).toBeCloseTo(Math.E, 5);
    // A plain wheel is the scroll's.
    const scroll = new WheelEvent('wheel', { deltaY: 40, cancelable: true });
    view.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(false);
    jest.advanceTimersByTime(149);
    expect(ends).toEqual([]);
    jest.advanceTimersByTime(2);
    expect(ends[0]).toBeCloseTo(Math.E, 5);
    dispose();
  });

  it('turns a drag into a pinch when a second finger comes down', () => {
    const ends: (readonly number[])[] = [];
    const scales: number[] = [];
    const { view, dispose } = mounted(() =>
      m$pinch(
        m$onDragEnded(
          m$drag(VStack(Text('photo')), () => {}),
          (d: readonly number[]) => ends.push(d),
        ),
        (p: readonly number[]) => scales.push(p[0] ?? 0),
      ),
    );
    expect(view.style.touchAction).toBe('none');
    pointer(view, 'pointerdown', 0, 0, { pointerId: 1 });
    pointer(document, 'pointermove', 0, 30, { pointerId: 1 });
    pointer(view, 'pointerdown', 100, 30, { pointerId: 2 });
    expect(ends).toEqual([[0, 30, 0, 0, 0, 0]]);
    pointer(document, 'pointermove', 50, 30, { pointerId: 2 });
    expect(scales.at(-1)).toBe(0.5);
    dispose();
  });
});

describe('double tap', () => {
  it('is given the point of the second tap, from the view’s top leading corner', () => {
    const points: (readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$onDoubleTap(VStack(Text('reel')), (p: readonly [number, number]) => points.push(p)),
    );
    view.getBoundingClientRect = () => ({ left: 20, top: 100 }) as DOMRect;
    view.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1, clientX: 50, clientY: 150 }),
    );
    view.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 2, clientX: 60, clientY: 140 }),
    );
    expect(points).toEqual([[40, 40]]);
    dispose();
  });
});

describe('tap', () => {
  it('is given the point of each tap, from the view’s top left corner, and is no button', () => {
    const points: (readonly number[])[] = [];
    const { view, dispose } = mounted(() =>
      m$onTap(VStack(Text('page')), (p: readonly [number, number]) => points.push(p)),
    );
    view.getBoundingClientRect = () => ({ left: 20, top: 100 }) as DOMRect;
    view.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1, clientX: 50, clientY: 150 }),
    );
    view.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1, clientX: 320, clientY: 900 }),
    );
    expect(points).toEqual([
      [30, 50],
      [300, 800],
    ]);
    // A tap names no action: the view takes no role and no tab stop.
    expect(view.hasAttribute('role')).toBe(false);
    expect(view.tabIndex).toBe(-1);
    dispose();
  });

  it('leaves a click the keyboard makes, which has no point, and a tap on a control inside it', () => {
    const points: (readonly number[])[] = [];
    const pressed = jest.fn();
    const { view, dispose } = mounted(() =>
      m$onTap(
        VStack(Text('page'), m$onPress(Text('reload'), pressed)),
        (p: readonly [number, number]) => points.push(p),
      ),
    );
    view.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 0, clientX: 5, clientY: 5 }),
    );
    const control = view.querySelector('[role="button"]') as HTMLElement;
    control.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1, clientX: 5, clientY: 5 }),
    );
    expect(pressed).toHaveBeenCalledTimes(1);
    expect(points).toEqual([]);
    dispose();
  });
});

describe('shake', () => {
  /** A `devicemotion` with this acceleration, gravity included (jsdom has no DeviceMotionEvent of its own). */
  function motion(x: number, y: number, z: number): Event {
    const event = new Event('devicemotion');
    Object.assign(event, { accelerationIncludingGravity: { x, y, z } });
    return event;
  }

  it('is told past 2.5 g, once a second at most, and not once the view is gone', () => {
    (window as unknown as { DeviceMotionEvent?: unknown }).DeviceMotionEvent = class {};
    const shakes = jest.fn();
    const { dispose } = mounted(() => m$onShake(VStack(Text('frame')), shakes));
    // At rest: gravity alone.
    window.dispatchEvent(motion(0, 0, 9.81));
    expect(shakes).not.toHaveBeenCalled();
    window.dispatchEvent(motion(20, 15, 9.81));
    expect(shakes).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(500);
    window.dispatchEvent(motion(20, 15, 9.81));
    expect(shakes).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(600);
    window.dispatchEvent(motion(-20, 15, 9.81));
    expect(shakes).toHaveBeenCalledTimes(2);
    dispose();
    jest.advanceTimersByTime(2000);
    window.dispatchEvent(motion(20, 15, 9.81));
    expect(shakes).toHaveBeenCalledTimes(2);
    delete (window as unknown as { DeviceMotionEvent?: unknown }).DeviceMotionEvent;
  });

  it('reads a reading past the threshold as a shake, and none as none', () => {
    expect(shaken({ x: 0, y: 0, z: SHAKE_THRESHOLD + 0.1 })).toBe(true);
    expect(shaken({ x: 0, y: 0, z: 9.81 })).toBe(false);
    expect(shaken(null)).toBe(false);
  });
});
