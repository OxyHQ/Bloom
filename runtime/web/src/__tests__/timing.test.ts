/** @jest-environment jsdom */
// `.animation(Animation)` on the DOM: an `Animation` of the app's own (the standard library's timing: `duration`, a
// cubic-bezier `curve`, a `wait`) set as the scope's custom properties, and the view's own size played when a change of the
// `.animation`'s value resizes it (measured by the runtime, from the size it showed). The transitions themselves are
// `nodes.css`'s, held by the Pixel's Chrome in the PR that added them.

import { $r, $signal, m$animation, m$delay, HStack, mount, Text } from '../index';
import { timingOf } from '../timing';

let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.firstElementChild as HTMLElement;
}

/** The observers jsdom lacks, each told its size by the test as the browser's layout would. */
const observed: {
  target: Element;
  watching: boolean;
  report: (width: number, height: number) => void;
}[] = [];
class FakeResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const known = observed.find((o) => o.target === target);
    if (known) {
      known.watching = true;
      return;
    }
    const entry = {
      target,
      watching: true,
      report: (width: number, height: number) => {
        if (!entry.watching) return;
        this.callback(
          [{ target, borderBoxSize: [{ inlineSize: width, blockSize: height }] } as never],
          this as never,
        );
      },
    };
    observed.push(entry);
  }
  disconnect() {}
  unobserve(target: Element) {
    const known = observed.find((o) => o.target === target);
    if (known) known.watching = false;
  }
}

beforeAll(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver;
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
  observed.length = 0;
  jest.useRealTimers();
});

const animation = (duration: number, curve: number[], wait = 0) => ({ duration, curve, wait });

describe('timingOf', () => {
  it('plays a token’s timing, and an Animation as its cubic-bezier over its length after its wait', () => {
    expect(timingOf('fade')).toMatchObject({ duration: 160, wait: 0 });
    expect(timingOf(animation(770, [0.3, 0, 0.38, 1]))).toEqual({
      duration: 770,
      easing: 'cubic-bezier(0.3, 0, 0.38, 1)',
      wait: 0,
    });
    expect(timingOf(animation(4200, [0, 0, 1, 1], 1300))).toEqual({
      duration: 4200,
      easing: 'cubic-bezier(0, 0, 1, 1)',
      wait: 1300,
    });
    expect(timingOf(undefined)).toBeUndefined();
  });
});

describe('.animation(Animation)', () => {
  it('sets its length, curve and wait on the view as the scope’s', () => {
    const view = draw(() => m$animation(Text('x'), animation(150, [0.42, 0, 1, 1], 80)));
    expect(view.style.getPropertyValue('--bl-motion-duration')).toBe('150ms');
    expect(view.style.getPropertyValue('--bl-motion-easing')).toBe('cubic-bezier(0.42, 0, 1, 1)');
    expect(view.style.getPropertyValue('--bl-motion-wait')).toBe('80ms');
  });

  it('keeps the gate open for its length, its wait and the view’s own `.delay`', async () => {
    const [value, setValue] = $signal(0);
    const view = draw(() =>
      m$delay(
        m$animation(
          Text('x'),
          animation(300, [0, 0, 1, 1], 1300),
          $r(() => value()),
        ),
        '250',
      ),
    );
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    setValue(1);
    await Promise.resolve();
    await Promise.resolve();
    jest.advanceTimersByTime(300 + 1300 + 250);
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('1');
    jest.advanceTimersByTime(100);
    expect(view.style.getPropertyValue('--bl-motion-on')).toBe('0');
  });

  it('plays the size a change of its value lays out, from the size it had, over the same timing, from a frame and never the observer', async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = ((f: FrameRequestCallback) => frames.push(f)) as never;
    const frame = () => {
      for (const f of frames.splice(0)) f(0);
    };
    try {
      const [text, setText] = $signal('Ask Alia');
      const view = draw(() =>
        m$animation(
          Text($r(() => text())),
          animation(240, [0.45, 0, 0.55, 1]),
          $r(() => text()),
        ),
      );
      const played: { frames: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
      // The resize playing: what the runtime hears when it ends.
      let running: Animation | undefined;
      view.animate = ((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
        played.push({ frames: keyframes, options });
        const resize = { cancel: () => resize.oncancel?.(null as never) } as Animation;
        running = resize;
        return resize;
      }) as never;
      const ro = observed.find((o) => o.target === view);
      if (!ro) throw new Error('Missing size observer');
      ro.report(96, 36);
      // A layout that is not a change of the value is at once.
      ro.report(98, 36);
      expect(played).toHaveLength(0);
      setText('Where should I start?');
      await Promise.resolve();
      await Promise.resolve();
      // The browser lays the new phrase out; its observer tells it, and nothing is played inside the callback.
      view.style.boxSizing = 'border-box';
      view.style.width = '171px';
      view.style.height = '36px';
      ro.report(171, 36);
      expect(played).toHaveLength(0);
      // The next frame, before it is drawn, reads the size laid out and plays from the one it had.
      frame();
      expect(played).toHaveLength(1);
      expect(played[0]?.frames).toEqual([{ width: '98px' }, { width: '171px' }]);
      expect(played[0]?.options).toMatchObject({
        duration: 240,
        easing: 'cubic-bezier(0.45, 0, 0.55, 1)',
        delay: 0,
      });
      // The frames that resize it as it plays are its own: the observer is not watching them.
      expect(ro.watching).toBe(false);
      // Once the resize ends it watches again, and where the view rests is no change.
      running?.onfinish?.(null as never);
      expect(ro.watching).toBe(true);
      ro.report(171, 36);
      frame();
      expect(played).toHaveLength(1);
    } finally {
      globalThis.requestAnimationFrame = raf;
    }
  });

  it('measures every sibling at rest before any resize changes the space available to the others', async () => {
    const frames: FrameRequestCallback[] = [];
    const raf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = ((f: FrameRequestCallback) => frames.push(f)) as never;
    try {
      const [step, advance] = $signal(0);
      const slot = (name: string) =>
        m$animation(
          Text(name),
          'fade',
          $r(() => step()),
        );
      const row = draw(() => HStack(slot('Archive'), slot('Read')));
      const targets: string[] = [];
      for (const [index, child] of Array.from(row.children).entries()) {
        const view = child as HTMLElement;
        view.style.boxSizing = 'border-box';
        view.style.width = '68px';
        view.style.height = '72px';
        observed.find((o) => o.target === view)?.report(index === 0 ? 214 : 24, 72);
        view.animate = ((keyframes: Keyframe[]) => {
          targets.push(String(keyframes[1]?.width));
          // Playing either first keyframe changes the space left in the flex row.
          (row.children[1 - index] as HTMLElement).style.width = '32px';
          return { cancel() {} };
        }) as never;
      }
      advance(1);
      await Promise.resolve();
      await Promise.resolve();
      expect(frames).toHaveLength(1);
      for (const frame of frames.splice(0)) frame(0);
      expect(targets).toEqual(['68px', '68px']);
    } finally {
      globalThis.requestAnimationFrame = raf;
    }
  });

  it('drops a disposed target without cancelling another tree’s resize in the same frame', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    const [value, setValue] = $signal(0);
    const view = () =>
      m$animation(
        Text('x'),
        'fade',
        $r(() => value()),
      );
    const first = draw(view);
    const secondHost = document.createElement('div');
    document.body.appendChild(secondHost);
    const unmount = mount(view as never, secondHost);
    try {
      const second = secondHost.firstElementChild as HTMLElement;
      for (const element of [first, second]) {
        element.style.boxSizing = 'border-box';
        element.style.width = '68px';
        element.style.height = '72px';
        element.animate = jest.fn(() => ({ cancel() {} })) as never;
        observed.find((o) => o.target === element)?.report(100, 72);
      }
      setValue(1);
      await Promise.resolve();
      await Promise.resolve();
      dispose?.();
      dispose = undefined;
      jest.advanceTimersByTime(32);
      expect(first.animate).not.toHaveBeenCalled();
      expect(second.animate).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
      secondHost.remove();
    }
  });

  it('plays no size under reduced motion', async () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce'),
      addEventListener() {},
      removeEventListener() {},
    })) as never;
    try {
      const [text, setText] = $signal('a');
      const view = draw(() =>
        m$animation(
          Text($r(() => text())),
          animation(240, [0, 0, 1, 1]),
          $r(() => text()),
        ),
      );
      const animate = jest.fn();
      view.animate = animate as never;
      const ro = observed.find((o) => o.target === view);
      if (!ro) throw new Error('Missing size observer');
      ro.report(40, 36);
      setText('a longer line');
      await Promise.resolve();
      await Promise.resolve();
      ro.report(140, 36);
      expect(animate).not.toHaveBeenCalled();
    } finally {
      window.matchMedia = matchMedia;
    }
  });
});
