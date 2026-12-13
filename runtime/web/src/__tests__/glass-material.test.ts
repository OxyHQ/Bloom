/** @jest-environment jsdom */
// Bloom's glass is one system (ADR 0014): `.bl-glass`, made by `glass()` (`glass.ts`), its tokens `--glass-*` from the theme. Nothing of the
// glass before it is left: no baked or live material presentation, no edge-glow masks or highlight filters, no surface optics variables.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Button, ButtonGroup, Icon, Text, m$blur, m$glass, m$style } from '../index';
import { STYLESHEET } from '../styles.generated';

const root = join(__dirname, '..', '..');
const OLD = [
  'bl-live',
  'bloom-surface-filter',
  'bloom-surface-highlight-filter',
  'bloom-surface-edge-glow',
  'bloom-surface-presence',
  'bloom-surface-solid',
  'bloom-surface-corner-y',
  'bloom-surface-backing',
  'bloom-surface-baked',
  'data-bloom-material',
  '--bl-backdrop',
  '--bl-own-backdrop',
  'bl-blur',
  'surfaceOpticsVars',
  'edgeGlowMask',
  'edgeLightFilter',
  'glass-motion',
  'bl-glass-sweep',
  'bl-glass-light',
  'sweepIfGlass',
  '--glass-shadow',
  '--glass-rim-light',
  '--glass-filter-moving',
  '--glass-filter',
];

/** The runtime's sources: its code, its stylesheets, its generator and its design tokens (not this test). */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(path);
    return /\.(ts|js|css|json)$/.test(entry.name) && !path.endsWith('glass-material.test.ts')
      ? [path]
      : [];
  });
}

test('no code of the glass before the new one is left in the web runtime', () => {
  const found: string[] = [];
  for (const file of [
    ...sources(join(root, 'src')),
    ...sources(join(root, 'scripts')),
    ...sources(join(root, 'design-tokens')),
  ]) {
    const text = readFileSync(file, 'utf8');
    for (const name of OLD)
      if (text.includes(name)) found.push(`${file.slice(root.length)}: ${name}`);
  }
  expect(found).toEqual([]);
});

test('every glass is one class from one function, with the theme’s tokens', () => {
  const glassButton = m$style(Button(Icon('')), 'glass');
  // Every Button but a plain one is the one glass base, whatever its style (ADR 0015's one Button).
  const styled = ['solid', 'subtle', 'outline', 'glassProminent'].map((style) =>
    m$style(Button(Text('Save')), style),
  );
  const plain = m$style(Button(Text('Save')), 'plain');
  for (const e of [
    glassButton,
    ...styled,
    ButtonGroup(Button(Text('a'))),
    m$glass(Text('g')),
    m$blur(Text('b')),
  ]) {
    expect(e.classList.contains('bl-glass')).toBe(true);
    expect(e.classList.contains('bl-material')).toBe(false);
  }
  expect(plain.classList.contains('bl-glass')).toBe(false);
  expect(plain.classList.contains('bl-material')).toBe(false);
  const css = STYLESHEET.replace(/\s+/g, ' ');
  expect(css).toContain('--glass-body:');
  expect(css).toMatch(/\.bl-glass::before\{[^}]*backdrop-filter:var\(--glass-body\)/);
  expect(css).toMatch(/\.bl-glass::after\{[^}]*backdrop-filter:var\(--glass-rim\)/);
  // The island itself reads no backdrop: its two layers do.
  expect(css).not.toMatch(/:root \.bl-glass\{[^}]*backdrop-filter/);
});

test('nothing of the WebGL glass is left: no renderer, no picture of the page, no clear glass', () => {
  const found: string[] = [];
  for (const file of [...sources(join(root, 'src')), ...sources(join(root, 'scripts'))]) {
    const text = readFileSync(file, 'utf8');
    for (const name of [
      'glass-engine',
      'glass-snapshot',
      'getGlassEngine',
      'data-bl-glass-ready',
      'data-bl-refract',
      'bl-glass-canvas',
      '--glass-filter',
      '--glass-cover',
    ])
      if (text.includes(name) && !file.includes('__tests__'))
        found.push(`${file.slice(root.length)}: ${name}`);
  }
  expect(found).toEqual([]);
});
