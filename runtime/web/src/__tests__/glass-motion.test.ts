/** @jest-environment jsdom */
// What moves on the glass moves only when asked, finitely, and leaves nothing behind (`glass-motion.ts`): the light under the finger while
// pressed, the sweep on a press, the moving filter while the page scrolls.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLASS_AWAKE_MS, SWEEP_MS, glassIsLite, sweep, wakeOnInteraction } from '../glass-motion';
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
  (Element.prototype as unknown as { animate: unknown }).animate = function (
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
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

test('a press on a glass button in a group lights the group’s island under the finger, sweeps it once, and leaves nothing when done', async () => {
  const inner = glassButton();
  const group = ButtonGroup(inner, glassButton());
  document.body.append(group);
  inner.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }));
  const layer = group.querySelector(':scope > .bl-glass-light');
  expect(layer).not.toBeNull();
  expect(inner.querySelector('.bl-glass-light')).toBeNull();
  expect(layer?.querySelector('.bl-glass-glow')).not.toBeNull();
  expect(layer?.querySelector('.bl-glass-sweep')).not.toBeNull();
  // Every motion is finite and plays a transform or an opacity alone.
  for (const run of runs) {
    expect(Number(run.options.duration)).toBeGreaterThan(0);
    expect(run.options.iterations ?? 1).toBe(1);
    for (const frame of run.keyframes)
      for (const key of Object.keys(frame).filter((k) => k !== 'offset' && k !== 'easing'))
        expect(['transform', 'opacity']).toContain(key);
  }
  document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  for (const run of runs) run.finish();
  await flush();
  expect(group.querySelector('.bl-glass-light')).toBeNull();
});

test('the sweep crosses once; nothing moves under reduced motion or a lite glass', async () => {
  const button = glassButton();
  document.body.append(button);
  sweep(button);
  expect(runs).toHaveLength(1);
  expect(runs[0]?.options.duration).toBe(SWEEP_MS);
  runs[0]?.finish();
  await flush();
  expect(button.querySelector('.bl-glass-light')).toBeNull();
  reducedMotion = true;
  sweep(button);
  button.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
  expect(runs).toHaveLength(1);
  reducedMotion = false;
  document.documentElement.setAttribute('data-bloom-transparency', 'reduced');
  expect(glassIsLite()).toBe(true);
  sweep(button);
  expect(runs).toHaveLength(1);
});

test('while the page scrolls the glass frosts with the moving filter, and at rest it is the material again', () => {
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

test('the stylesheet: the lens and the moving filter only where the material is glass and transparent, and the light layer is no segment', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  expect(css).toContain(
    '@media (prefers-reduced-transparency: no-preference) and (prefers-contrast: no-preference) and (forced-colors: none)',
  );
  expect(css).toContain('backdrop-filter: var(--bloom-surface-filter) var(--bl-lens);');
  expect(css).toContain(
    'backdrop-filter: var(--bloom-surface-filter-moving, var(--bloom-surface-filter));',
  );
  expect(css).toContain(
    '> :not([hidden], .bl-glass-light) ~ :not([hidden], .bl-glass-light)::before',
  );
});
