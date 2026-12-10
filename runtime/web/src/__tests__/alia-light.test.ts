/** @jest-environment jsdom */
import { $r, $signal, m$aliaLight, m$corner, mount, ZStack } from '../index';
import { GLASS_AWAKE_MS } from '../glass-motion';
import {
  edgePoint,
  orbitKeyframes,
  outlineOf,
  rotationAt,
  SPECTRUM_FALLOFF,
  SPECTRUM_LIGHT,
  SPECTRUM_REST_FRAME,
  spectrumField,
  spectrumPhase,
} from '../alia-light';

describe("the light's geometry", () => {
  const pill = outlineOf(200, 40, 9999);

  it('makes a pill of a corner larger than half the shorter side, and keeps a smaller one', () => {
    expect(pill.radius).toBe(20);
    expect(outlineOf(200, 100, 20).radius).toBe(20);
    expect(outlineOf(200, 100, 0).radius).toBe(0);
  });

  it('goes clockwise from the top edge, tangent to the upper-left corner', () => {
    expect(edgePoint(0, pill)).toEqual({ x: 20, y: 0 });
    // The straight top is 160 long and the whole outline 2 * 160 + 2 * pi * 20.
    const lap = 2 * 160 + 2 * Math.PI * 20;
    const end = edgePoint(160 / lap, pill);
    expect(end.x).toBeCloseTo(180);
    expect(end.y).toBeCloseTo(0);
    const bottom = edgePoint((160 + Math.PI * 20) / lap, pill);
    expect(bottom.x).toBeCloseTo(180);
    expect(bottom.y).toBeCloseTo(40);
    expect(edgePoint(1, pill).x).toBeCloseTo(20);
  });

  it('follows a rounded rectangle that is not a pill, and a square one', () => {
    const card = outlineOf(300, 120, 20);
    const lap = 2 * 260 + 2 * 80 + 2 * Math.PI * 20;
    expect(edgePoint((260 + Math.PI * 20 + 80) / lap, card).y).toBeCloseTo(120);
    expect(edgePoint(0.25, outlineOf(100, 100, 0))).toEqual({ x: 100, y: 0 });
  });

  it('eases its speed from 0.68 to 1.32 times the mean and comes round in one lap', () => {
    expect(spectrumPhase(0)).toBe(0);
    expect(spectrumPhase(4400 / 50)).toBeCloseTo(0, 9);
    const slow = spectrumPhase(2) - spectrumPhase(0);
    const mid = spectrumPhase(44 + 1) - spectrumPhase(44);
    expect(slow / (100 / 4400)).toBeCloseTo(0.68, 1);
    expect(mid / (50 / 4400)).toBeCloseTo(1.32, 1);
  });

  it('turns the spectrum towards the light, by each half axis', () => {
    // At the top middle of any outline the direction is straight up: zero degrees.
    const top = (outlineOf(200, 40, 9999).width / 2 - 20) / (2 * 160 + 2 * Math.PI * 20);
    expect(rotationAt(top, pill)).toBeCloseTo(0, 5);
    // A quarter lap along a wide pill is on the right edge, nearer 90 degrees than the corner of the box.
    expect(rotationAt((160 + (Math.PI * 20) / 2) / (2 * 160 + 2 * Math.PI * 20), pill)).toBeCloseTo(
      90,
      5,
    );
  });

  it('bakes the whole orbit as one track, its angle never going back', () => {
    const frames = orbitKeyframes(pill);
    expect(frames).toHaveLength(121);
    const angles = frames.map((f) =>
      Number.parseFloat(/rotate\((-?[\d.]+)deg\)/.exec(String(f.transform))![1]!),
    );
    for (let i = 1; i < angles.length; i++)
      expect(angles[i]!).toBeGreaterThanOrEqual(angles[i - 1]! - 1e-9);
    expect(angles[angles.length - 1]! - angles[0]!).toBeCloseTo(360, 3);
  });

  it("writes the spectrum as a conic gradient in the page's scheme, each stop at its strength", () => {
    expect(spectrumField.startsWith('conic-gradient(from -180deg,')).toBe(true);
    expect(spectrumField.match(/light-dark\(/g)).toHaveLength(SPECTRUM_LIGHT.length);
    expect(spectrumField).toContain('light-dark(#1398a8, #45c0cb) 100%');
    expect(spectrumField).toContain('72.0deg');
    expect(SPECTRUM_FALLOFF[0]).toEqual([-0.5, 0]);
  });
});

function stubLayout(width: number, height: number) {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get: () => height,
  });
}

type Run = {
  currentTime: number;
  paused: boolean;
  keyframes: Keyframe[];
  cancelled: boolean;
  plays: number;
};
let runs: Run[];
let observers: { resize: (() => void)[]; view: ((visible: boolean) => void)[] };
let reduced: { matches: boolean; listeners: (() => void)[] };

afterEach(() => {
  document.body.innerHTML = '';
});

beforeEach(() => {
  runs = [];
  observers = { resize: [], view: [] };
  reduced = { matches: false, listeners: [] };
  stubLayout(200, 40);
  HTMLElement.prototype.animate = function (
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
  ) {
    const run: Run = {
      currentTime: 0,
      paused: false,
      keyframes: keyframes as Keyframe[],
      cancelled: false,
      plays: 0,
    };
    runs.push(run);
    return Object.assign(run, {
      effect: { setKeyframes: (next: Keyframe[]) => (run.keyframes = next) },
      pause: () => (run.paused = true),
      play: () => {
        run.paused = false;
        run.plays++;
      },
      cancel: () => (run.cancelled = true),
    }) as unknown as Animation;
  } as typeof HTMLElement.prototype.animate;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    constructor(private cb: () => void) {
      observers.resize.push(cb);
    }
    observe() {}
    disconnect() {}
  };
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
      observers.view.push((visible) => cb([{ isIntersecting: visible }]));
    }
    observe() {}
    disconnect() {}
  };
  window.matchMedia = ((query: string) => ({
    media: query,
    get matches() {
      return reduced.matches;
    },
    addEventListener: (_: string, fn: () => void) => reduced.listeners.push(fn),
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

function lit(build: () => HTMLElement) {
  const host = document.body.appendChild(document.createElement('div'));
  const remove = mount(build, host);
  return { host, node: host.firstElementChild as HTMLElement, remove };
}

describe('`.aliaLight()` on the DOM', () => {
  it('adds the light as a child that takes no layout, round the view and beyond its edge', () => {
    const { node } = lit(() => m$aliaLight(ZStack()));
    expect(node.classList.contains('bl-alia-lit')).toBe(true);
    const light = node.querySelector('.bl-alia-light') as HTMLElement;
    expect(light.getAttribute('aria-hidden')).toBe('true');
    // 40 px high: a unit of 40, a reach of ceil(40 * 0.58) = 24 px on every side.
    expect(light.style.inset).toBe('-24px');
    const mask = node.querySelector('mask')!;
    expect(light.style.maskImage).toBe(`url(#${mask.id})`);
    expect(mask.getAttribute('width')).toBe(String(200 + 48));
    expect(mask.getAttribute('height')).toBe(String(40 + 48));
    // Four corner tiles and four rails, as the web's rim mask.
    expect(mask.querySelectorAll('rect')).toHaveLength(8);
    expect(mask.querySelectorAll('radialGradient')).toHaveLength(4);
    expect(node.querySelector<HTMLElement>('.bl-alia-light-scale')!.style.transform).toBe(
      'scaleX(5)',
    );
  });

  it('keeps the halo of a control, not of a card as tall as it is wide', () => {
    stubLayout(300, 200);
    const { node } = lit(() => m$aliaLight(ZStack(), 'xl'));
    // The unit is capped at 44: a reach of ceil(44 * 0.58) = 26 px.
    expect(node.querySelector<HTMLElement>('.bl-alia-light')!.style.inset).toBe('-26px');
  });

  it('travels at the resting frame to start, and keeps one orbit when the outline changes', () => {
    const { node } = lit(() => m$aliaLight(ZStack()));
    expect(runs).toHaveLength(1);
    expect(runs[0]!.currentTime).toBe(SPECTRUM_REST_FRAME * 50);
    // It waits at its frame until it comes into view, then travels.
    expect(runs[0]!.paused).toBe(true);
    observers.view[0]!(true);
    expect(runs[0]!.paused).toBe(false);
    stubLayout(260, 40);
    observers.resize.forEach((cb) => cb());
    expect(runs).toHaveLength(1);
    expect(runs[0]!.keyframes).toHaveLength(121);
    expect(node.querySelector<HTMLElement>('.bl-alia-light-scale')!.style.transform).toBe(
      'scaleX(6.5)',
    );
  });

  it('rests while it is paused, keeps its place, and goes on from it', async () => {
    const [paused, setPaused] = $signal(false);
    lit(() =>
      m$aliaLight(
        ZStack(),
        'full',
        $r(() => paused()),
      ),
    );
    observers.view[0]!(true);
    expect(runs[0]!.paused).toBe(false);
    setPaused(true);
    await Promise.resolve();
    expect(runs[0]!.paused).toBe(true);
    setPaused(false);
    await Promise.resolve();
    expect(runs).toHaveLength(1);
    expect(runs[0]!.paused).toBe(false);
  });

  it('starts at rest, with no animation, when it is paused from the first frame', () => {
    const { node } = lit(() => m$aliaLight(ZStack(), 'full', true));
    expect(runs).toHaveLength(0);
    expect(node.querySelector<HTMLElement>('.bl-alia-light-rotor')!.style.transform).toMatch(
      /^rotate\(/,
    );
  });

  it('does not animate when the person asks for reduced motion, and starts when they stop asking', () => {
    reduced.matches = true;
    const { node } = lit(() => m$aliaLight(ZStack()));
    expect(runs).toHaveLength(0);
    const rotor = node.querySelector<HTMLElement>('.bl-alia-light-rotor')!;
    const rest = rotor.style.transform;
    expect(rest).toMatch(/^rotate\(-?[\d.]+deg\)$/);
    reduced.matches = false;
    reduced.listeners.forEach((fn) => fn());
    expect(runs).toHaveLength(1);
    reduced.matches = true;
    reduced.listeners.forEach((fn) => fn());
    expect(runs[0]!.cancelled).toBe(true);
    expect(rotor.style.transform).toBe(rest);
  });

  it('moves for one lap as it comes into view and when the person comes to it, then keeps its place', () => {
    jest.useFakeTimers();
    try {
      const { node } = lit(() => m$aliaLight(ZStack()));
      observers.view[0]!(true);
      expect(runs[0]!.paused).toBe(false);
      jest.advanceTimersByTime(GLASS_AWAKE_MS);
      // At rest: paused where it was (the look it had while moving), no frame drawn for it.
      expect(runs[0]!.paused).toBe(true);
      expect(runs[0]!.cancelled).toBe(false);
      node.dispatchEvent(new Event('pointerenter'));
      expect(runs[0]!.paused).toBe(false);
      jest.advanceTimersByTime(GLASS_AWAKE_MS - 1);
      node.dispatchEvent(new Event('pointerdown'));
      jest.advanceTimersByTime(GLASS_AWAKE_MS - 1);
      expect(runs[0]!.paused).toBe(false);
      jest.advanceTimersByTime(1);
      expect(runs[0]!.paused).toBe(true);
      expect(runs).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps still while the view is out of the viewport', () => {
    lit(() => m$aliaLight(ZStack()));
    observers.view[0]!(true);
    observers.view[0]!(false);
    expect(runs[0]!.paused).toBe(true);
    observers.view[0]!(true);
    expect(runs[0]!.paused).toBe(false);
  });

  it('follows a corner that changes', async () => {
    const [corner, setCorner] = $signal<string>('full');
    const { node } = lit(() =>
      m$aliaLight(
        ZStack(),
        $r(() => corner()),
      ),
    );
    const curve = () => node.querySelector('radialGradient')!.getAttribute('r');
    // A pill of 40: radius 20, and the corner's gradient reaches 0.57 units past it.
    expect(Number(curve())).toBeCloseTo(20 + 0.57 * 40);
    setCorner('none');
    await Promise.resolve();
    expect(Number(curve())).toBeCloseTo(0.57 * 40);
  });

  it('moves the clip of a view that clips before it is lit, out to the light, and gives it back', () => {
    const { host, node, remove } = lit(() => m$aliaLight(m$corner(ZStack(), 'xl'), 'xl'));
    expect(node.style.overflow).toBe('clip');
    expect(node.style.overflowClipMargin).toBe('24px');
    remove();
    expect(host.querySelector('.bl-alia-light')).toBeNull();
  });

  it('leaves the clip of a view that is clipped after it is lit, as the chain reads', () => {
    const { node } = lit(() => m$corner(m$aliaLight(ZStack(), 'xl'), 'xl'));
    expect(node.style.overflow).toBe('hidden');
  });

  it('is gone with the view', () => {
    const { host, remove } = lit(() => m$aliaLight(ZStack()));
    remove();
    expect(host.querySelector('.bl-alia-light')).toBeNull();
    expect(host.querySelector('mask')).toBeNull();
    expect(runs[0]!.cancelled).toBe(true);
  });
});
