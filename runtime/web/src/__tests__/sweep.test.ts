/** @jest-environment jsdom */
// A navigation that asks for a sweep (`push(route, transition: .sweep(from:))`, `sweep.ts`): nothing plays, and the screen changes as it always
// does, where the browser has no view transitions, no WebGL, or the person asked for less motion; where it plays, the change runs inside the
// sweep's view transition, the old page's picture is cut each frame, and once the band has crossed no frame is asked for and its canvas is gone.

import { $r, installRoutes, m$title, mount, Text, VStack } from '../index';
import { navigationPush, navigationRoot } from '../navigator';
import { sweepFrom, sweepPage, sweepScreen } from '../sweep';

type Doc = Document & { startViewTransition?: unknown };

const canvasContext = HTMLCanvasElement.prototype.getContext;
const animate = Element.prototype.animate;

/** A WebGL context that records what it is asked to draw. */
function fakeGl(compiling = 0) {
  const drawn = { count: 0 };
  // With KHR_parallel_shader_compile, the program is there after `compiling` questions.
  let asked = 0;
  const parallel = compiling > 0 ? { COMPLETION_STATUS_KHR: 0x91b1 } : null;
  const gl = new Proxy(
    {
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      ARRAY_BUFFER: 3,
      STATIC_DRAW: 4,
      FLOAT: 5,
      COLOR_BUFFER_BIT: 6,
      TRIANGLE_STRIP: 7,
      LINK_STATUS: 8,
      createShader: () => ({}),
      createProgram: () => ({}),
      createBuffer: () => ({}),
      getExtension: (name: string) => (name === 'KHR_parallel_shader_compile' ? parallel : null),
      getProgramParameter: (_program: unknown, what: number) =>
        what === 0x91b1 ? ++asked > compiling : true,
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      drawArrays: () => {
        drawn.count++;
      },
    } as Record<string, unknown>,
    { get: (target, key: string) => (key in target ? target[key] : () => undefined) },
  );
  return { gl, drawn };
}

/** The browser's View Transitions: the update runs, its pictures are up once it has, and skipping ends it. */
function fakeTransitions() {
  const started: { skipped: boolean }[] = [];
  (document as Doc).startViewTransition = (update: () => Promise<void> | void) => {
    let end!: () => void;
    const finished = new Promise<void>((resolve) => {
      end = resolve;
    });
    const done = Promise.resolve().then(update);
    const record = { skipped: false };
    started.push(record);
    done.then(() => setTimeout(end, 5000));
    return {
      updateCallbackDone: done,
      ready: done,
      finished,
      skipTransition: () => {
        record.skipped = true;
        end();
      },
    };
  };
  return started;
}

/** Frames, run by hand: each `frame()` runs the callbacks asked for before it, at the clock it is given. */
function fakeFrames() {
  let queue: FrameRequestCallback[] = [];
  let clock = 0;
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  globalThis.requestAnimationFrame = (callback) => {
    queue.push(callback);
    return queue.length;
  };
  return {
    asked: () => queue.length,
    frame: (at: number) => {
      clock = at;
      const run = queue;
      queue = [];
      for (const callback of run) callback(at);
    },
    at: (at: number) => {
      clock = at;
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  delete (document as Doc).startViewTransition;
  HTMLCanvasElement.prototype.getContext = canvasContext;
  Element.prototype.animate = animate;
  jest.restoreAllMocks();
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-sweep');
});

describe('sweepPage', () => {
  it('plays nothing where the browser has no view transitions: the caller turns the page', () => {
    const change = jest.fn();
    expect(sweepPage({ at: { x: 0, y: 0 }, work: Promise.resolve(), change })).toBe(false);
    expect(change).not.toHaveBeenCalled();
  });

  it('plays nothing under reduced motion', () => {
    fakeTransitions();
    const media = jest.fn((query: string) => ({ matches: query.includes('reduce') }));
    globalThis.matchMedia = media as never;
    try {
      const change = jest.fn();
      expect(sweepPage({ at: { x: 0, y: 0 }, work: Promise.resolve(), change })).toBe(false);
      expect(change).not.toHaveBeenCalled();
    } finally {
      delete (globalThis as { matchMedia?: unknown }).matchMedia;
    }
  });

  it('plays nothing without WebGL', () => {
    fakeTransitions();
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    // (A page without WebGL keeps having none: a module of its own, so the next test's has it.)
    jest.isolateModules(() => {
      const fresh = require('../sweep') as typeof import('../sweep');
      const change = jest.fn();
      expect(fresh.sweepPage({ at: { x: 0, y: 0 }, work: Promise.resolve(), change })).toBe(false);
      expect(change).not.toHaveBeenCalled();
    });
    expect(document.querySelector('canvas')).toBeNull();
  });

  it('turns the page inside the transition, cuts the old picture each frame, and asks for no frame once the band has crossed', async () => {
    const started = fakeTransitions();
    const { gl, drawn } = fakeGl();
    HTMLCanvasElement.prototype.getContext = (() => gl) as never;
    const clips: { currentTime: number | null; cancelled: boolean }[] = [];
    Element.prototype.animate = () => {
      const clip = { currentTime: 0 as number | null, cancelled: false };
      clips.push(clip);
      return Object.assign(clip, {
        pause: () => {},
        cancel: () => {
          clip.cancelled = true;
        },
      }) as never;
    };
    const frames = fakeFrames();
    const button = document.createElement('button');
    document.body.appendChild(button);
    const change = jest.fn();

    expect(
      sweepPage({
        ...sweepFrom(button, 'top'),
        // As a navigation asks for it (`sweepScreen`): no wait, and the reference's blow after one.
        tune: { gather: 0, hold: 0, snap: 175 },
        work: Promise.resolve(),
        change,
      }),
    ).toBe(true);
    // The band is over the page, and what was pressed takes no second press while the page turns.
    expect(document.querySelector('canvas[data-sweep-band]')).not.toBeNull();
    expect(button.inert).toBe(true);
    // A second sweep while one plays: nothing.
    expect(sweepPage({ at: { x: 0, y: 0 }, work: Promise.resolve(), change: jest.fn() })).toBe(
      false,
    );

    await flush();
    // The blow (175 ms), then the turn.
    frames.frame(16);
    frames.frame(200);
    expect(document.documentElement.hasAttribute('data-sweep')).toBe(true);
    await flush();
    expect(change).toHaveBeenCalledTimes(1);
    // The pictures are up: the band runs, and the old page's clip follows it.
    frames.frame(216);
    frames.frame(600);
    expect(clips.length).toBeGreaterThan(0);
    expect(clips[0]?.currentTime).toBeGreaterThan(0);
    // The front has left the screen: the transition ends before the band has faded.
    frames.frame(1300);
    expect(started[0]?.skipped).toBe(true);
    // The band's run (1700 ms) is over: no frame asked for, the canvas gone, the page the page again.
    frames.frame(216 + 1700 + 16);
    await flush();
    expect(frames.asked()).toBe(0);
    expect(document.querySelector('canvas[data-sweep-band]')).toBeNull();
    expect(document.documentElement.hasAttribute('data-sweep')).toBe(false);
    expect(button.inert).toBe(false);
    expect(clips.every((clip) => clip.cancelled)).toBe(true);
    const after = drawn.count;
    frames.frame(5000);
    expect(drawn.count).toBe(after);
  });
});

describe('the first sweep', () => {
  it('does not wait for the GPU to compile its band: the page turns, and the band is drawn from the frame it is there', async () => {
    jest.isolateModules(() => {
      fresh = require('../sweep') as typeof import('../sweep');
    });
    fakeTransitions();
    const { gl, drawn } = fakeGl(3);
    HTMLCanvasElement.prototype.getContext = (() => gl) as never;
    Element.prototype.animate = (() => ({
      pause: () => {},
      cancel: () => {},
      currentTime: 0,
    })) as never;
    const frames = fakeFrames();
    const change = jest.fn();
    expect(
      fresh.sweepPage({
        at: { x: 200, y: 0 },
        tune: { gather: 0, hold: 0, snap: 175 },
        work: Promise.resolve(),
        change,
      }),
    ).toBe(true);
    await flush();
    frames.frame(16);
    frames.frame(32);
    expect(drawn.count).toBe(0);
    frames.frame(48);
    expect(drawn.count).toBe(1);
    frames.frame(200);
    await flush();
    expect(change).toHaveBeenCalledTimes(1);
  });
});
let fresh: typeof import('../sweep');

describe('a navigation that asks for a sweep', () => {
  it('without view transitions, changes the screen as any other (sweepScreen plays nothing)', () => {
    const apply = jest.fn();
    expect(sweepScreen(apply, { kind: 'sweep', from: 'top' }, null)).toBe(false);
    expect(apply).not.toHaveBeenCalled();
  });

  it('pushes the route, and the screen changes, where no sweep can play', async () => {
    installRoutes({ root: 'home', routes: { home: [], done: [] }, tabs: [] } as never, {});
    history.replaceState(null, '', '/');
    // (Cases without values reach a screen as their names.)
    const screen = (route: string) => m$title(VStack(Text($r(() => `at:${route}`))), route);
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await flush();
      navigationPush('done', { kind: 'sweep', from: 'bottom' });
      // The sweep's module is loaded on the first one; then nothing plays here, and the screen changes as it always does.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(location.pathname).toBe('/done');
      expect(document.querySelector('.bl-navigation-screen:not([hidden])')?.textContent).toContain(
        'at:done',
      );
    } finally {
      dispose();
    }
  });
});
