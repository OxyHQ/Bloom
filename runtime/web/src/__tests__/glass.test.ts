/** @jest-environment jsdom */
// The glass (`glass.ts`): its rim and its lens are drawn once for its size and kept; nothing moves on it by itself; while the page scrolls
// the lens reads the colours once; a press shows no light.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLASS_AWAKE_MS, glass, wakeOnInteraction } from '../glass';
import { Button, ButtonGroup, Icon, m$shape, m$style } from '../index';

type Run = { keyframes: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void };
let runs: Run[];
let reducedMotion = false;

beforeEach(() => {
  runs = [];
  reducedMotion = false;
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-bloom-transparency');
  window.matchMedia = ((query: string) => ({
    media: query,
    matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  (Element.prototype as unknown as { animate: unknown }).animate = (
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) => {
    let finish = () => {};
    const finished = new Promise<void>((resolve) => {
      finish = resolve;
    });
    runs.push({ keyframes, options, finish: () => finish() });
    return { finished, cancel() {} };
  };
});

const glassButton = () => m$shape(m$style(Button(Icon('')), 'glass'), 'circle');
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

test('a press shows no light, no glare and no sweep: only the button’s own feedback', async () => {
  const inner = glassButton();
  const group = ButtonGroup(inner, glassButton());
  document.body.append(group);
  inner.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
  document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  await flush();
  expect(runs).toHaveLength(0);
  expect(document.querySelector('.bl-glass > [aria-hidden="true"]:not(.bl-icon)')).toBeNull();
});

test('a glass is given its rim once for its size, the same picture for the same corners, and lets it go when it is no glass', () => {
  type Observed = { cb: ResizeObserverCallback; targets: Set<Element> };
  const observers: Observed[] = [];
  const real = (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
  (window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    o: Observed;
    constructor(cb: ResizeObserverCallback) {
      this.o = { cb, targets: new Set() };
      observers.push(this.o);
    }
    observe(t: Element) {
      this.o.targets.add(t);
    }
    unobserve(t: Element) {
      this.o.targets.delete(t);
    }
    disconnect() {}
  };
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = (
    window as unknown as { ResizeObserver: unknown }
  ).ResizeObserver;
  const canvas = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  const getContext = canvas.getContext;
  const toDataURL = canvas.toDataURL;
  let pictures = 0;
  canvas.getContext = () => ({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  });
  canvas.toDataURL = () => `data:image/png;base64,${++pictures}`;
  localStorage.clear();
  try {
    const sized = (w: number, h: number) => {
      const e = document.body.appendChild(document.createElement('div'));
      Object.defineProperty(e, 'offsetWidth', { value: w });
      Object.defineProperty(e, 'offsetHeight', { value: h });
      e.style.borderRadius = `${h / 2}px`;
      return e;
    };
    const a = sized(36, 36);
    const b = sized(36, 36);
    glass(a, { refraction: true });
    glass(b, { refraction: true });
    const observer = observers.at(-1)!;
    observer.cb(
      [...observer.targets].map((target) => ({ target }) as ResizeObserverEntry),
      {} as ResizeObserver,
    );
    expect(a.style.getPropertyValue('--bl-rim')).toMatch(/^url\(data:image\/png/);
    // One picture for both: the same corners.
    expect(b.style.getPropertyValue('--bl-rim')).toBe(a.style.getPropertyValue('--bl-rim'));
    expect(pictures).toBe(1);
    // Kept for the next visit: the page's storage holds it.
    expect(Object.keys(localStorage).some((k) => k.startsWith('bl-glass:1:rim:'))).toBe(true);
    // jsdom is no Chromium: no lens, the glass frosts.
    expect(a.hasAttribute('data-bl-lens')).toBe(false);
    glass(a, false);
    expect(a.style.getPropertyValue('--bl-rim')).toBe('');
    expect(observer.targets.has(a)).toBe(false);
  } finally {
    canvas.getContext = getContext;
    canvas.toDataURL = toDataURL;
    (window as unknown as { ResizeObserver?: unknown }).ResizeObserver = real;
    (globalThis as unknown as { ResizeObserver?: unknown }).ResizeObserver = real;
  }
});

test('while the page scrolls the glass does not bend, and at rest it is the glass again', () => {
  jest.useFakeTimers();
  try {
    document.body.append(glassButton());
    const root = document.documentElement;
    document.dispatchEvent(new Event('scroll'));
    expect(root.hasAttribute('data-bl-scrolling')).toBe(true);
    jest.advanceTimersByTime(100);
    document.dispatchEvent(new Event('scroll'));
    jest.advanceTimersByTime(159);
    expect(root.hasAttribute('data-bl-scrolling')).toBe(true);
    jest.advanceTimersByTime(1);
    expect(root.hasAttribute('data-bl-scrolling')).toBe(false);
    // A lite glass (less transparency asked) keeps its material while scrolling.
    root.setAttribute('data-bloom-transparency', 'reduced');
    document.dispatchEvent(new Event('scroll'));
    expect(root.hasAttribute('data-bl-scrolling')).toBe(false);
  } finally {
    jest.useRealTimers();
  }
});

test('a light that wakes on interaction moves for one lap, then rests', () => {
  jest.useFakeTimers();
  try {
    const host = document.body.appendChild(document.createElement('div'));
    const log: string[] = [];
    const { wake, stop } = wakeOnInteraction(
      host,
      () => log.push('wake'),
      () => log.push('rest'),
    );
    wake();
    jest.advanceTimersByTime(GLASS_AWAKE_MS);
    host.dispatchEvent(new Event('focusin'));
    jest.advanceTimersByTime(GLASS_AWAKE_MS);
    stop();
    host.dispatchEvent(new Event('pointerenter'));
    expect(log).toEqual(['wake', 'rest', 'wake', 'rest']);
  } finally {
    jest.useRealTimers();
  }
});

test('the stylesheet: the island is its own body (lens where it bends and not while scrolling, the frost elsewhere), the solid body where less transparency is asked, no shadow', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  expect(css).toContain(
    '@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)',
  );
  expect(css).toContain(':root .bl-glass { box-shadow: none;');
  expect(css).toContain(':root .bl-glass[data-bl-lens] {');
  expect(css).toContain('backdrop-filter: var(--glass-lens-filter) var(--bl-lens);');
  expect(css).toMatch(
    /:root\[data-bl-scrolling\] \.bl-glass\[data-bl-lens\] \{ -webkit-backdrop-filter: var\(--glass-lens-filter\); backdrop-filter: var\(--glass-lens-filter\); \}/,
  );
  expect(css).toContain('backdrop-filter: var(--glass-filter);');
  // No layer inside the island reads the backdrop: Chromium reads one only up to the island (a stacking context).
  expect(css).not.toMatch(/\.bl-glass::before \{[^}]*backdrop-filter/);
  expect(css).toContain('> :not([hidden]) ~ :not([hidden])::before');
});
