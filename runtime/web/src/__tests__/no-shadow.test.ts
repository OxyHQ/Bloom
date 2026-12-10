/** @jest-environment jsdom */
// No surface casts a shadow (ADR 0015, the owner's call): no glass, no material, no button, no toolbar island, no panel, no control. A
// `box-shadow` may draw a line (a ring or a hairline: no blur, at most one axis offset by a pixel) or a focus ring, never a shadow
// (a blur, or an offset that is not a hairline); `filter: drop-shadow` never. The whole stylesheet is read, the theme's tokens included.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STYLESHEET } from '../styles.generated';

/** The layers of a `box-shadow` value, split at the commas outside parentheses. */
function layers(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Whether a layer is a shadow: a blur, or an offset other than a one-pixel hairline. Rings (`0 0 0 2px`) and hairlines pass. */
function isShadow(layer: string): boolean {
  if (/^(none|inherit|initial|unset)$/.test(layer)) return false;
  // A token: what it holds is checked where it is defined.
  if (/^var\(--[\w-]+\)$/.test(layer)) return false;
  const lengths = layer
    .replace(/\binset\b/, '')
    .replace(/(rgba?|hsla?|color-mix|light-dark|oklab|oklch|color)\([^)]*\)/g, '')
    .replace(/var\([^)]*\)/g, '')
    .trim()
    .split(/\s+/)
    .filter((t) => /^-?[\d.]+(px|rem|em)?$|^calc\(/.test(t));
  const [x = '0', y = '0', blur = '0'] = lengths;
  const px = (t: string) => (t.startsWith('calc(') ? 1 : Math.abs(Number.parseFloat(t)) || 0);
  if (px(blur) > 0) return true;
  const ox = px(x);
  const oy = px(y);
  return ox > 1 || oy > 1 || (ox > 0 && oy > 0);
}

const src = join(__dirname, '..');
const sheets = readdirSync(src).filter((f) => f.endsWith('.css'));

test('no rule of the runtime draws a shadow', () => {
  const found: string[] = [];
  for (const [file, text] of [
    ...sheets.map((f) => [f, readFileSync(join(src, f), 'utf8')] as const),
    ['styles.generated.ts', STYLESHEET] as const,
  ]) {
    const css = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const body = m[2] ?? '';
      for (const d of body.matchAll(
        /(?:^|;)\s*(--[\w-]*shadow[\w-]*|--[\w-]*-sh|--surface-elevation[\w-]*|box-shadow)\s*:\s*([^;]+)/g,
      ))
        for (const layer of layers(d[2] ?? ''))
          if (isShadow(layer))
            found.push(`${file}: ${(m[1] ?? '').trim().slice(0, 80)} { ${d[1]}: ${layer} }`);
      if (/filter\s*:[^;]*drop-shadow/.test(body))
        found.push(`${file}: ${(m[1] ?? '').trim().slice(0, 80)} drop-shadow`);
    }
  }
  expect(found).toEqual([]);
});

test('the check knows a shadow from a line', () => {
  expect(isShadow('0 1px 2px rgb(0 0 0 / 0.1)')).toBe(true);
  expect(isShadow('inset 0 -3px 6px -2px rgb(0 0 0 / .06)')).toBe(true);
  expect(isShadow('0 4px 0 red')).toBe(true);
  expect(isShadow('0 0 0 2px var(--ring)')).toBe(false);
  expect(isShadow('inset 0 0 0 1px var(--surface-hairline)')).toBe(false);
  expect(isShadow('inset 0 -1px 0 var(--border)')).toBe(false);
  expect(isShadow('inset 0 0 0 calc(var(--bl-radio-size, 16px) / 16) var(--bl-rd-edge)')).toBe(
    false,
  );
});
