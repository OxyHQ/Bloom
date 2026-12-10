/** @jest-environment jsdom */
// `AgentAvatar` on the DOM: the look its character names, and the motion it plays: the idle loop, the keys that
// play the reaction and the work clip, and when it holds still (portrait, paused, off screen, reduced motion).

import { inflateRawSync } from 'node:zlib';
import {
  $r,
  $signal,
  AgentAvatar,
  m$interactive,
  m$paused,
  m$portrait,
  m$size,
  mount,
} from '../index';
import { animatingAvatars } from '../agent-avatar';
import { setBavInflater } from '../agent-avatar-bav';

/** Frames are driven by hand: `tick(ms)` runs the page's one frame loop that long, 1/60 s a frame. */
let queue: ((now: number) => void)[] = [];
let clock = 0;
function tick(ms: number): void {
  const end = clock + ms;
  while (clock < end && queue.length) {
    clock += 1000 / 60;
    const run = queue;
    queue = [];
    for (const f of run) f(clock);
  }
}
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};

let observer: ((entries: { isIntersecting: boolean }[]) => void)[] = [];
let reduced = false;
const realRaf = globalThis.requestAnimationFrame;
beforeAll(() => setBavInflater((bytes) => new Uint8Array(inflateRawSync(bytes))));
beforeEach(() => {
  queue = [];
  clock = 0;
  observer = [];
  reduced = false;
  globalThis.requestAnimationFrame = ((f: (now: number) => void) => (
    queue.push(f), queue.length
  )) as never;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
      observer.push(cb);
    }
    observe() {}
    disconnect() {}
  };
  globalThis.matchMedia = ((q: string) => ({
    matches: reduced && q.includes('reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  })) as never;
});
afterEach(() => {
  // Everything a test mounted goes, and the frame loop runs dry (its handle is module state).
  for (const h of hosts.splice(0)) h.dispose();
  tick(200);
});
afterAll(() => {
  globalThis.requestAnimationFrame = realRaf;
});

const hosts: { dispose(): void }[] = [];
function host(build: () => unknown) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const dispose = mount(build as never, el);
  const made = {
    el,
    paths: () => [...el.querySelectorAll('svg > path:not([data-halo])')] as SVGPathElement[],
    ds: () =>
      [...el.querySelectorAll('svg > path:not([data-halo])')].map((p) => p.getAttribute('d')),
    dispose: () => {
      dispose();
      el.remove();
    },
  };
  hosts.push(made);
  return made;
}

describe('AgentAvatar look', () => {
  it('paints the body with its named colour and the preset’s own when none', async () => {
    const pink = host(() => AgentAvatar({ preset: 'purple_heart', color: 'pink' }));
    const own = host(() => AgentAvatar({ preset: 'purple_heart' }));
    const hex = host(() => AgentAvatar({ preset: 'purple_heart', bodyColor: '#ffd838' }));
    await settle();
    expect(pink.paths()[0]!.getAttribute('fill')).toBe('#fa70ab');
    expect(own.paths()[0]!.getAttribute('fill')).toBe('#dd6adc');
    expect(hex.paths()[0]!.getAttribute('fill')).toBe('#ffd838');
    // Its hands and the rest keep theirs.
    expect(pink.paths().length).toBeGreaterThan(1);
    // The depth clips of the engine's frame are the paths' clips.
    expect(pink.paths().some((p) => p.getAttribute('clip-path')?.startsWith('url(#bl-aa'))).toBe(
      true,
    );
    [pink, own, hex].forEach((h) => h.dispose());
  });

  it('draws another accessory as that character’s still, which does not move', async () => {
    const authored = host(() => AgentAvatar({ preset: 'blue_beret' }));
    const bare = host(() => AgentAvatar({ preset: 'blue_beret', accessory: 'none' }));
    await settle();
    tick(200);
    expect(authored.paths().length).toBeGreaterThan(bare.paths().length);
    expect(animatingAvatars()).toBe(1);
    [authored, bare].forEach((h) => h.dispose());
  });

  it('draws an empty box for a preset it has no character for, and keeps it named', async () => {
    const nobody = host(() => m$size(AgentAvatar({ preset: 'nobody' }), 40));
    await settle();
    expect(nobody.paths()).toHaveLength(0);
    expect(nobody.el.querySelector('[role=img]')).not.toBeNull();
    nobody.dispose();
  });
});

describe('AgentAvatar built from parts', () => {
  /** Waits for the engine and the catalogue to load and draw (they are imported the first time). */
  const drawn = async (h: { paths(): SVGPathElement[] }) => {
    for (let i = 0; i < 200 && h.paths().length === 0; i++) await settle();
  };
  const UNKNOWN = { shape: 'rounded_cube', eyes: 'oval', eyewear: 'none', accessory: 'none' };

  it('draws a look with no preset live, its body in the account colour', async () => {
    const h = host(() => AgentAvatar({ ...UNKNOWN, accountColor: 'gray' }));
    await drawn(h);
    expect(h.paths().length).toBeGreaterThan(1);
    // `gray` is the colour preset's seed (#607d8b) lifted to the skin floor.
    expect(h.paths()[0]!.getAttribute('fill')).toMatch(/^#[0-9a-f]{6}$/);
    h.dispose();
  }, 60_000);

  it('sad, shakes its head as it appears and then plays its idle', async () => {
    const h = host(() => {
      const el = AgentAvatar(UNKNOWN) as unknown as { $own: { mood(v: string): void } };
      el.$own.mood('sad');
      return el;
    });
    await drawn(h);
    for (let i = 0; i < 200 && animatingAvatars() === 0; i++) await settle();
    const seen = new Set<string>();
    for (let t = 0; t < 1400; t += 100) {
      tick(100);
      seen.add(h.ds().join(''));
    }
    expect(seen.size).toBeGreaterThan(3);
    expect(animatingAvatars()).toBe(1);
    h.dispose();
  }, 60_000);
});

describe('AgentAvatar motion', () => {
  it('loops its idle clip on the 30 fps grid and writes a path only when its frame changes', async () => {
    const h = host(() => AgentAvatar({ preset: 'blue_beret' }));
    await settle();
    const writes: string[] = [];
    const set = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name: string, value: string) {
      if (name === 'd' && this.parentNode && this.parentNode.nodeName === 'svg') writes.push(value);
      return set.call(this, name, value);
    };
    try {
      const seen = new Set<string | null>();
      for (let t = 0; t < 9500; t += 100) {
        tick(100);
        seen.add(h.ds()[0]!);
      }
      // The gestures of the clip move the body: more than one outline, far fewer writes than 60 a second.
      expect(seen.size).toBeGreaterThan(5);
      expect(writes.length).toBeGreaterThan(0);
      expect(writes.length).toBeLessThan(9.5 * 30 * 6 + 12);
    } finally {
      Element.prototype.setAttribute = set;
    }
    expect(animatingAvatars()).toBe(1);
    h.dispose();
  });

  it('shares one frame loop between avatars and stops it when none is left', async () => {
    const a = host(() => AgentAvatar({ preset: 'blue_beret' }));
    const b = host(() => AgentAvatar({ preset: 'alfred' }));
    await settle();
    expect(animatingAvatars()).toBe(2);
    expect(queue).toHaveLength(1);
    a.dispose();
    b.dispose();
    tick(100);
    expect(animatingAvatars()).toBe(0);
    expect(queue).toHaveLength(0);
  });

  it('holds still as a portrait, paused, or under reduced motion', async () => {
    const portrait = host(() => m$portrait(AgentAvatar({ preset: 'blue_beret' })));
    const paused = host(() => m$paused(AgentAvatar({ preset: 'blue_beret' })));
    reduced = true;
    const still = host(() => AgentAvatar({ preset: 'blue_beret' }));
    await settle();
    tick(500);
    expect(animatingAvatars()).toBe(0);
    const before = still.ds();
    tick(4000);
    expect(still.ds()).toEqual(before);
    expect(portrait.paths().length).toBeGreaterThan(0);
    [portrait, paused, still].forEach((h) => h.dispose());
  });

  it('draws nothing while off screen and picks up again when it is seen', async () => {
    const h = host(() => AgentAvatar({ preset: 'blue_beret' }));
    await settle();
    expect(animatingAvatars()).toBe(1);
    observer.forEach((cb) => cb([{ isIntersecting: false }]));
    expect(animatingAvatars()).toBe(0);
    observer.forEach((cb) => cb([{ isIntersecting: true }]));
    expect(animatingAvatars()).toBe(1);
    h.dispose();
  });

  it('plays the reaction on a new key, and the work clip for its cycles, then returns to idle', async () => {
    const [reaction, setReaction] = $signal(0);
    const [working, setWorking] = $signal(0);
    const h = host(() =>
      AgentAvatar(
        { preset: 'purple_heart' },
        $r(() => ({ reactionKey: reaction(), workingKey: working(), workingCycles: 2 })),
      ),
    );
    await settle();
    // The idle loop is the character's own breathing: every outline it draws in a whole round.
    const idle = new Set<string>();
    for (let t = 0; t < 6100; t += 33) {
      tick(33);
      idle.add(h.ds().join('|'));
    }
    const rest = h.ds();
    setReaction(1);
    await settle();
    const frames = new Set<string>();
    for (let t = 0; t < 2200; t += 50) {
      tick(50);
      frames.add(h.ds().join('|'));
    }
    // The reaction moves the character, and 2.6 s later it is at rest again.
    expect(frames.size).toBeGreaterThan(8);
    tick(1000);
    // Back in the idle loop: what it draws is one of the idle frames.
    expect(idle.has(h.ds().join('|'))).toBe(true);
    setWorking(1);
    await settle();
    const work = new Set<string>();
    for (let t = 0; t < 4000; t += 50) {
      tick(50);
      work.add(h.paths().length + ':' + h.ds().join('|'));
    }
    // The work clip draws the hands and the screen: more paths than the character at rest.
    expect([...work].some((f) => Number(f.split(':')[0]) > rest.length)).toBe(true);
    h.dispose();
  });

  it('fades in on an entrance key', async () => {
    const [key, setKey] = $signal(0);
    const h = host(() =>
      AgentAvatar(
        { preset: 'blue_beret' },
        $r(() => ({ entranceKey: key() })),
      ),
    );
    await settle();
    setKey(1);
    await settle();
    tick(50);
    const svg = h.el.querySelector('svg')!;
    expect(Number(svg.style.opacity)).toBeLessThan(1);
    tick(400);
    expect(svg.style.opacity).toBe('');
    h.dispose();
  });

  it('plays the reaction on a press when interactive, without taking the event', async () => {
    const h = host(() => m$interactive(AgentAvatar({ preset: 'purple_heart' })));
    await settle();
    const rest = h.ds();
    let bubbled = false;
    h.el.addEventListener('pointerdown', () => (bubbled = true));
    h.el
      .querySelector('.bl-agent-avatar')!
      .dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(bubbled).toBe(true);
    const seen = new Set<string>();
    for (let t = 0; t < 1500; t += 50) {
      tick(50);
      seen.add(h.ds().join('|'));
    }
    expect(seen.size).toBeGreaterThan(5);
    expect(rest.length).toBeGreaterThan(0);
    h.dispose();
  });
});
