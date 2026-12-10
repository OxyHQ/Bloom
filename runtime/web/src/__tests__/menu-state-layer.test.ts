/** @jest-environment jsdom */
// A highlighted menu row (hover, focus, chosen, pressed) is a translucent layer of the menu's ink over the glass, from the theme's state
// numbers (`spec.glass.state`), never an opaque fill; its corners are concentric inside the panel's padding (the panel's radius less it).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STYLESHEET } from '../styles.generated';

const css = (file: string) =>
  readFileSync(join(__dirname, '..', file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')');
const spec = JSON.parse(
  readFileSync(
    join(__dirname, '..', '..', '..', '..', 'compiler', 'spec', 'language.json'),
    'utf8',
  ),
);

test('the state layers are the spec’s numbers, translucent', () => {
  const sheet = STYLESHEET.replace(/\s+/g, ' ');
  expect(sheet).toContain(`--state-hover:${spec.glass.state.hover}`);
  expect(sheet).toContain(`--state-pressed:${spec.glass.state.pressed}`);
  expect(spec.glass.state.hover).toBeGreaterThan(0);
  expect(spec.glass.state.pressed).toBeLessThan(1);
  const floating = css('floating.css');
  expect(floating).toContain(
    '--bl-menu-row: color-mix(in srgb, var(--bl-menu-text) calc(var(--state-hover) * 100%), transparent);',
  );
  expect(floating).toContain(
    '--bl-menu-row-pressed: color-mix(in srgb, var(--bl-menu-text) calc(var(--state-pressed) * 100%), transparent);',
  );
  // No opaque row fill is baked per theme any more.
  expect(sheet).not.toMatch(/--bl-menu-row:(#|rgb\(|oklch)/);
});

test('menu items and listbox options take the layers, a press the stronger one', () => {
  const menu = css('menu.css');
  expect(menu).toMatch(
    /\.bl-menu-item[^{]*:hover[^{]*\{ background-color: var\(--bl-menu-row\); \}/,
  );
  expect(menu).toMatch(
    /\.bl-menu-item[^{]*:active \{ background-color: var\(--bl-menu-row-pressed\); \}/,
  );
  const listbox = css('listbox.css');
  expect(listbox).toContain('background-color: var(--bl-menu-row);');
  expect(listbox).toMatch(
    /\.bl-option[^{]*:active \{ background-color: var\(--bl-menu-row-pressed\); \}/,
  );
});

test('the highlight is concentric: the panel’s radius less its padding and border', () => {
  const floating = css('floating.css');
  const radius = Number(/--bl-shape-radius: (\d+)px/.exec(floating)?.[1]);
  const inset = Number(/--bl-shape-inset: (\d+)px/.exec(floating)?.[1]);
  const padding = Number(/padding: (\d+)px;/.exec(floating)?.[1]);
  expect(inset).toBe(padding + 1);
  expect(radius - inset).toBe(9);
  const nodes = css('nodes.css');
  expect(nodes).toMatch(
    /\.bl-menu-item, \.bl-option \{ border-radius: max\(0px, calc\(var\(--bl-shape-radius, 0px\) - var\(--bl-shape-inset, 0px\)\)\);/,
  );
  // No radius of its own on an option.
  expect(css('listbox.css')).not.toMatch(/\.bl-option \{[^}]*border-radius/);
});
