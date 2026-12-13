/** @jest-environment jsdom */
// The glass (`glass.ts`, ADR 0017): CSS alone, drawn by the compositor from the page's own pixels; nothing moves on it by itself; a press
// shows no light; the stylesheet draws the body and the rim from the theme's tokens, and the solid body where less transparency is asked.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLASS_AWAKE_MS, glass, wakeOnInteraction } from '../glass';
import { Button, ButtonGroup, Icon, m$shape, m$style } from '../index';
import { STYLESHEET } from '../styles.generated';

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

test('a glass is a class: no canvas, no observer, no picture of the page, no storage', () => {
  const e = document.body.appendChild(document.createElement('div'));
  e.classList.add('bl-material');
  glass(e);
  expect(e.classList.contains('bl-glass')).toBe(true);
  expect(e.classList.contains('bl-material')).toBe(false);
  expect(e.children).toHaveLength(0);
  glass(e, false);
  expect(e.classList.contains('bl-glass')).toBe(false);
  const source = readFileSync(join(__dirname, '..', 'glass.ts'), 'utf8');
  for (const gone of [
    'getContext',
    'webgl',
    'Observer',
    'localStorage',
    'requestAnimationFrame',
    'drawDom',
    'createElement',
  ])
    expect(source.includes(gone) ? gone : '').toBe('');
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

test('the stylesheet: the body and the rim are the glass’s two layers under its content, from the theme’s tokens; solid where less transparency is asked; no shadow', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')');
  expect(css).toContain(
    '@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)',
  );
  expect(css).toContain(':root .bl-glass { box-shadow: none; background-color: transparent; }');
  // The island reads no backdrop itself (no layer of it could read past it): its body and its rim do.
  expect(css).not.toMatch(/\.bl-glass \{[^}]*backdrop-filter/);
  expect(css).toMatch(/\.bl-glass::before \{[^}]*backdrop-filter: var\(--glass-body\)/);
  expect(css).toMatch(/\.bl-glass::after \{[^}]*backdrop-filter: var\(--glass-rim\)/);
  // Nothing in the glass's stacking context blends: a blend would make the island a backdrop root and its layers read nothing.
  const glassRules = [...css.matchAll(/([^{}]*\.bl-glass[^{}]*)\{([^{}]*)\}/g)].map(
    (m) => m[2] ?? '',
  );
  for (const body of glassRules) expect(body.includes('mix-blend-mode') ? body : '').toBe('');
  expect(css).toContain('> :not([hidden]) ~ :not([hidden])::before');
  // Every number is the theme's, per scheme: light, dark, and a view's own scheme.
  const sheet = STYLESHEET.replace(/\s+/g, ' ');
  for (const token of [
    '--glass-body:',
    '--glass-veil:',
    '--glass-rim:',
    '--glass-rim-alpha:',
    '--scrim-color:',
  ])
    expect(sheet).toContain(token);
  expect(sheet).toMatch(/\[data-bloom-scheme=dark\]\{--glass-body:/);
});

test('no glass fades or blurs itself: an opacity or a filter on a glass would make it a backdrop root, and its layers would read nothing', () => {
  const css = ['nodes.css', 'dialog.css', 'floating.css', 'menu.css', 'listbox.css']
    .map((f) => readFileSync(join(__dirname, '..', f), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');
  const fades = new Set<string>();
  for (const m of css.matchAll(/@keyframes ([\w-]+) \{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g))
    if (/opacity|filter/.test(m[2] ?? '')) fades.add(m[1] ?? '');
  const host =
    /\.bl-(glass|dialog-root|dialog|floating-in|floating-out|button-group|bottom-tabs)(?![\w-])/;
  const found: string[] = [];
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const name = /animation(?:-name)?: ([\w-]+)/.exec(m[2] ?? '')?.[1];
    if (!name || !fades.has(name)) continue;
    for (const selector of (m[1] ?? '').split(',').map((s) => s.trim()))
      if (host.test(selector) && !/(::before|::after|> \*|\.bl-dialog-backdrop)$/.test(selector))
        found.push(`${selector}: ${name}`);
  }
  expect(found).toEqual([]);
});

test('a floating panel is the same glass under the overlay’s veil and blur, more opaque and more blurred than an island’s, per scheme', () => {
  const panel = document.createElement('div');
  glass(panel, true, 'overlay');
  expect(panel.getAttribute('data-bl-glass')).toBe('overlay');
  glass(panel, false);
  expect(panel.hasAttribute('data-bl-glass')).toBe(false);
  const sheet = STYLESHEET.replace(/\s+/g, ' ');
  const island = (scheme: RegExp) => Number(scheme.exec(sheet)?.[1]);
  const light = /:root\{[^}]*--glass-veil:([\d.]+)/;
  const lightOverlay = /:root\{[^}]*--glass-overlay-veil:([\d.]+)/;
  const dark = /\[data-bloom-scheme=dark\]\{[^}]*--glass-veil:([\d.]+)/;
  const darkOverlay = /\[data-bloom-scheme=dark\]\{[^}]*--glass-overlay-veil:([\d.]+)/;
  expect(island(lightOverlay)).toBeGreaterThan(island(light));
  expect(island(darkOverlay)).toBeGreaterThan(island(dark));
  // Near opaque, so what is behind does not show through (the owner's hover card over a Follow button), and still glass.
  for (const veil of [island(lightOverlay), island(darkOverlay)]) {
    expect(veil).toBeGreaterThanOrEqual(0.75);
    expect(veil).toBeLessThan(1);
  }
  // Its body is the island's filter under a wider blur, so the text behind it does not read.
  const blur = (scheme: RegExp) => {
    const body = scheme.exec(sheet)?.[1] ?? '';
    return {
      px: Number(/blur\(([\d.]+)px\)/.exec(body)?.[1]),
      rest: body.replace(/blur\([^)]*\)/, ''),
    };
  };
  for (const [overlay, body] of [
    [/:root\{[^}]*--glass-overlay-body:([^;}]+)/, /:root\{[^}]*--glass-body:([^;}]+)/],
    [
      /\[data-bloom-scheme=dark\]\{[^}]*--glass-overlay-body:([^;}]+)/,
      /\[data-bloom-scheme=dark\]\{[^}]*--glass-body:([^;}]+)/,
    ],
  ] as const) {
    expect(blur(overlay).px).toBeGreaterThan(1.5 * blur(body).px);
    expect(blur(overlay).rest).toBe(blur(body).rest);
  }
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
  expect(css).toContain(
    '.bl-glass[data-bl-glass="overlay"] { --glass-veil: var(--glass-overlay-veil); --glass-body: var(--glass-overlay-body); --glass-step: 0%; }',
  );
  // Every floating panel asks for it.
  for (const file of [
    'menu.ts',
    'popover.ts',
    'listbox.ts',
    'hover-card.ts',
    'user-hover-card.ts',
    'date-picker.ts',
    'sheet.ts',
    'nodes.ts',
  ])
    expect(
      `${file}: ${readFileSync(join(__dirname, '..', file), 'utf8').includes("'overlay')")}`,
    ).toBe(`${file}: true`);
});

test('a light glass is veiled one surface step above the page, the step the engine takes off any colour, and a dark one in its background', async () => {
  const { buildTheme, buildThemeFromSeed, APP_COLOR_NAMES } = await import('../paint-engine/solve');
  const { surfaceFillOn } = await import('../paint-engine/styles/surface-levels');
  const { mixColors } = await import('../paint-engine/styles/color-contrast');
  const sheet = STYLESHEET.replace(/\s+/g, ' ');
  const step = (scheme: RegExp) => Number(scheme.exec(sheet)?.[1]) / 100;
  const light = step(/:root\{[^}]*--glass-step:([\d.]+)%/);
  expect(step(/\[data-bloom-scheme=light\]\{[^}]*--glass-step:([\d.]+)%/)).toBe(light);
  expect(step(/\[data-bloom-scheme=dark\]\{[^}]*--glass-step:([\d.]+)%/)).toBe(0);
  // Any colour, a preset or a seed: the veil is the fill the engine puts one step above the page (`surfaceFillOn`), so the glass reads on
  // the page instead of lifting to white.
  const themes = [
    ...APP_COLOR_NAMES.slice(0, 6).map((preset) => buildTheme(preset, 'light')),
    ...['#1d9bf0', '#ef4444', '#10b981', '#7c3aed', '#808080', '#ffffff'].map((seed) =>
      buildThemeFromSeed(seed, 'light'),
    ),
  ];
  for (const theme of themes)
    expect(mixColors(theme.colors.background, theme.colors.text, light)).toBe(
      surfaceFillOn(theme, theme.colors.background),
    );
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
  expect(css).toContain(
    'var( --glass-tint, color-mix(in srgb, var(--background), var(--foreground) var(--glass-step, 0%)) ) calc(var(--glass-veil) * 100%)',
  );
});
