/** @jest-environment jsdom */
// The glass (`glass.ts`): a panel's rim is drawn once for its size and kept; nothing moves on the glass by itself; a press shows no light;
// the stylesheet gives the island its own look until the renderer draws it (`glass-renderer.test.ts`), and the solid body where it is not.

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
  expect(
    document.querySelector('.bl-glass > [aria-hidden="true"]:not(.bl-icon, .bl-glass-canvas)'),
  ).toBeNull();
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

test('without WebGL2 the glass that bends is the solid body and a hairline', () => {
  const real = window.IntersectionObserver;
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
  const getContext = proto.getContext;
  proto.getContext = () => null;
  try {
    const button = glassButton();
    document.body.append(button);
    expect(document.documentElement.hasAttribute('data-bl-glass-solid')).toBe(true);
    expect(button.hasAttribute('data-bl-refract')).toBe(true);
    expect(button.querySelector('canvas')).toBeNull();
  } finally {
    proto.getContext = getContext;
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = real;
    document.documentElement.removeAttribute('data-bl-glass-solid');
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

test('the stylesheet: the island is its own body until the renderer draws it, the solid body where less transparency is asked or WebGL2 is missing, no shadow', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  expect(css).toContain(
    '@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)',
  );
  expect(css).toContain(':root .bl-glass { box-shadow: none;');
  expect(css).toContain('backdrop-filter: var(--glass-filter);');
  // Drawn by the renderer: the island's own body, frost and rim give way.
  expect(css).toMatch(
    /:root \.bl-glass\[data-bl-glass-ready\] \{ background-color: transparent; -webkit-backdrop-filter: none; backdrop-filter: none; \}/,
  );
  expect(css).toContain('.bl-glass[data-bl-glass-ready]::after { content: none; }');
  expect(css).toContain(':root[data-bl-glass-solid] .bl-glass[data-bl-refract]');
  // The SVG lens and its scrolling switch are gone.
  expect(css).not.toContain('data-bl-lens');
  expect(css).not.toContain('data-bl-scrolling');
  // No layer inside the island reads the backdrop: Chromium reads one only up to the island (a stacking context).
  expect(css).not.toMatch(/\.bl-glass::before \{[^}]*backdrop-filter/);
  expect(css).toContain('> :not([hidden]) ~ :not([hidden])::before');
});
