/** @jest-environment jsdom */
// `Lottie` on the DOM (Oxy's stickers): it loads its player and its animation only once it is in sight, plays only while it is in sight
// and its page is visible, lets its player go after a while out of sight, fetches a source once for every Lottie of it, and under reduced
// motion keeps its still and loads nothing. The player is a stand-in (`setLottieLoader`): what it was told is what is checked.

import { $signal, Image, m$fallback, m$label, m$loop, m$paused, m$speed, mount } from '../index';
import { LOTTIE_RELEASE_MS, Lottie, setLottieLoader } from '../lottie';

interface Fake {
  calls: string[];
  options: { loop: boolean; autoplay: boolean; animationData: unknown };
  loop: boolean | number;
  destroyed: boolean;
}

let made: Fake[] = [];
let loads = 0;

function fakePlayer() {
  loads += 1;
  return Promise.resolve({
    loadAnimation(options: Fake['options'] & { container: Element }) {
      const listeners: Record<string, (() => void)[]> = {};
      const fake: Fake & Record<string, unknown> = {
        calls: [],
        options,
        loop: options.loop,
        destroyed: false,
        isLoaded: false,
        isPaused: true,
        totalFrames: 60,
        play: () => fake.calls.push('play'),
        pause: () => fake.calls.push('pause'),
        setSpeed: (s: number) => fake.calls.push(`speed ${s}`),
        goToAndStop: (v: number) => fake.calls.push(`stop ${v}`),
        addEventListener: (name: string, cb: () => void) => {
          listeners[name] = [...(listeners[name] ?? []), cb];
          return () => {};
        },
        destroy: () => {
          fake.destroyed = true;
          options.container.replaceChildren();
        },
      };
      options.container.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
      made.push(fake);
      setTimeout(() => {
        fake.isLoaded = true;
        for (const cb of listeners.DOMLoaded ?? []) cb();
      }, 0);
      return fake;
    },
  } as never);
}

/** The one observer every Lottie shares, as a stand-in: `show(e, on)` says whether `e` is in sight. */
let observed: Element[] = [];
let report: ((entries: { target: Element; isIntersecting: boolean }[]) => void) | undefined;
const show = (e: Element, on: boolean) => report?.([{ target: e, isIntersecting: on }]);

let reduced = false;

beforeAll(() => {
  (globalThis as Record<string, unknown>).IntersectionObserver = class {
    constructor(cb: typeof report) {
      report = cb;
    }
    observe(e: Element) {
      observed.push(e);
    }
    unobserve(e: Element) {
      observed = observed.filter((o) => o !== e);
    }
    disconnect() {}
  };
  (globalThis as Record<string, unknown>).matchMedia = (query: string) => ({
    matches: query.includes('reduced-motion') && reduced,
    addEventListener() {},
    removeEventListener() {},
  });
});

beforeEach(() => {
  made = [];
  loads = 0;
  reduced = false;
  setLottieLoader(fakePlayer);
});

const ANIMATION = '{"v":"5.9.0","fr":60,"ip":0,"op":60,"w":512,"h":512,"layers":[]}';
const settle = () =>
  new Promise((resolve) => setTimeout(resolve, 0)).then(() => new Promise((r) => setTimeout(r, 0)));

function mounted(build: () => unknown) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    lottie: () => host.querySelector('.bl-lottie') as HTMLElement,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

describe('Lottie', () => {
  it('loads nothing until it is in sight, then plays its animation over its still', async () => {
    const view = mounted(() =>
      m$label(
        m$loop(m$fallback(Lottie(ANIMATION), Image('https://cdn.example/still.webp'))),
        'Heart',
      ),
    );
    const e = view.lottie();
    expect(e.getAttribute('role')).toBe('img');
    expect(e.getAttribute('aria-label')).toBe('Heart');
    await settle();
    expect(loads).toBe(0);
    expect(made).toHaveLength(0);
    expect((e.querySelector('.bl-lottie-still') as HTMLElement).hidden).toBe(false);

    show(e, true);
    await settle();
    expect(made).toHaveLength(1);
    expect(made[0]?.options.autoplay).toBe(false);
    expect(made[0]?.calls).toContain('play');
    expect(made[0]?.loop).toBe(true);
    expect((e.querySelector('.bl-lottie-still') as HTMLElement).hidden).toBe(true);
    expect((e.querySelector('.bl-lottie-player') as HTMLElement).hidden).toBe(false);
    view.dispose();
    expect(made[0]?.destroyed).toBe(true);
  });

  it('pauses out of sight and lets its player go after a while, showing its still again', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    const view = mounted(() =>
      m$fallback(Lottie(ANIMATION), Image('https://cdn.example/still.webp')),
    );
    const e = view.lottie();
    show(e, true);
    await jest.runAllTimersAsync();
    const first = made[0] as Fake;
    first.calls.length = 0;
    show(e, false);
    expect(first.calls).toEqual(['pause']);
    expect(first.destroyed).toBe(false);
    jest.advanceTimersByTime(LOTTIE_RELEASE_MS);
    expect(first.destroyed).toBe(true);
    expect((e.querySelector('.bl-lottie-still') as HTMLElement).hidden).toBe(false);
    expect(e.querySelector('svg')).toBeNull();
    // Back in sight: a new player from the decoded animation, the player's chunk not fetched again.
    show(e, true);
    await jest.runAllTimersAsync();
    expect(made).toHaveLength(2);
    expect(made[1]?.options.animationData).toBe(first.options.animationData);
    expect(loads).toBe(1);
    view.dispose();
    jest.useRealTimers();
  });

  it('keeps its player when it is back in sight before the release', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
    const view = mounted(() => Lottie(ANIMATION));
    const e = view.lottie();
    show(e, true);
    await jest.runAllTimersAsync();
    show(e, false);
    jest.advanceTimersByTime(LOTTIE_RELEASE_MS / 2);
    show(e, true);
    jest.advanceTimersByTime(LOTTIE_RELEASE_MS);
    expect(made).toHaveLength(1);
    expect(made[0]?.destroyed).toBe(false);
    expect(made[0]?.calls.at(-1)).toBe('play');
    view.dispose();
    jest.useRealTimers();
  });

  it('holds while paused and plays at its speed once it is not', async () => {
    const [paused, setPaused] = $signal(true);
    const view = mounted(() => m$speed(m$paused(Lottie(ANIMATION), paused), 2));
    show(view.lottie(), true);
    await settle();
    const a = made[0] as Fake;
    expect(a.calls).toContain('speed 2');
    expect(a.calls).not.toContain('play');
    setPaused(false);
    await settle();
    expect(a.calls.at(-1)).toBe('play');
    view.dispose();
  });

  it('pauses while its page is hidden', async () => {
    const view = mounted(() => Lottie(ANIMATION));
    show(view.lottie(), true);
    await settle();
    const a = made[0] as Fake;
    const state = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(a.calls.at(-1)).toBe('pause');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(a.calls.at(-1)).toBe('play');
    if (state) Object.defineProperty(document, 'visibilityState', state);
    else delete (document as unknown as Record<string, unknown>).visibilityState;
    view.dispose();
  });

  it('under reduced motion keeps its still and loads no player; without one, holds its first frame', async () => {
    reduced = true;
    const view = mounted(() =>
      m$fallback(Lottie(ANIMATION), Image('https://cdn.example/still.webp')),
    );
    show(view.lottie(), true);
    await settle();
    expect(loads).toBe(0);
    expect(made).toHaveLength(0);
    view.dispose();

    const bare = mounted(() => Lottie(ANIMATION));
    show(bare.lottie(), true);
    await settle();
    expect(made[0]?.calls).toContain('stop 0');
    expect(made[0]?.calls).not.toContain('play');
    bare.dispose();
  });

  it('fetches a source once for every Lottie of it', async () => {
    const fetched: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((url: string) => {
      fetched.push(url);
      return Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(ANIMATION)) });
    }) as never;
    const url = 'https://cloud.example/sticker.json';
    const view = mounted(() => [Lottie(url), Lottie(url), Lottie(url)]);
    for (const e of view.host.querySelectorAll('.bl-lottie')) show(e, true);
    await settle();
    expect(fetched).toEqual([url]);
    expect(made).toHaveLength(3);
    expect(new Set(made.map((m) => m.options.animationData)).size).toBe(1);
    view.dispose();
    globalThis.fetch = realFetch;
  });

  it('shows its still where the animation cannot be loaded', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (() =>
      Promise.resolve({ ok: false, json: () => Promise.reject() })) as never;
    const view = mounted(() =>
      m$fallback(
        Lottie('https://cloud.example/missing.json'),
        Image('https://cdn.example/still.webp'),
      ),
    );
    show(view.lottie(), true);
    await settle();
    expect(made).toHaveLength(0);
    expect((view.lottie().querySelector('.bl-lottie-still') as HTMLElement).hidden).toBe(false);
    view.dispose();
    globalThis.fetch = realFetch;
  });
});
