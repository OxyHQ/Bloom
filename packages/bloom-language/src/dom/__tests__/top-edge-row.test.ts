import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  bottomEdgeForegroundMask,
  PROGRESSIVE_BOTTOM_EDGE_LENGTH,
  PROGRESSIVE_EDGE_STOPS,
  PROGRESSIVE_TOP_EDGE_STOPS,
  PROGRESSIVE_TOP_EDGE_TAIL,
} from '../../../../../src/design-tokens/progressive-edge';
import { DOM_STRUCTURE } from '../structure.generated';
import { STYLESHEET } from '../styles.generated';

// The top toolbar's edge effect (the blur and the foreground fade under a floating top toolbar) lives inside the
// toolbar's box: it starts at the box's top (the screen's top edge, behind the status bar and the cutout, when the
// toolbar pads by the safe area) and ends at the row's foot, with no tail past it. Not checked in a browser.

const nodes = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
const flat = (css: string) => css.replace(/\s+/g, ' ');

function topBlock(sheet: string, property: string): string {
  const at = sheet.indexOf(property);
  expect(at).toBeGreaterThan(-1);
  return sheet.slice(at, sheet.indexOf('}', at));
}

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('the top toolbar edge in %s', (_name, sheet) => {
  it('has no tail below the toolbar, and the bottom edge keeps its own', () => {
    expect(sheet).toContain(
      '.bl-top-toolbar{--bl-reading-transition:0px;--bl-progressive-edge-mask:',
    );
    // The bottom edge fades over its own, longer length (a banner's fade spread over 72, not trailing off in a faint tail).
    expect(PROGRESSIVE_BOTTOM_EDGE_LENGTH).toBe(72);
    expect(sheet).toContain(
      `.bl-screen-bottom-toolbar{--bl-reading-transition:${PROGRESSIVE_BOTTOM_EDGE_LENGTH}px;--bl-progressive-edge-mask:`,
    );
    expect(PROGRESSIVE_TOP_EDGE_TAIL).toBe(0);
    // Every rule that states the top toolbar's tail states none.
    const rules = [
      ...sheet.matchAll(
        /([^{}]*\.bl-top-toolbar[^{},]*)\{[^}]*--bl-reading-transition:\s*([^;}]+)/g,
      ),
    ];
    expect(rules.length).toBeGreaterThan(0);
    for (const m of rules) expect(m[2]?.trim()).toBe('0px');
  });

  it('masks the blur with a smoothstep that arrives at nothing exactly on the box foot', () => {
    const block = topBlock(
      sheet,
      '.bl-top-toolbar{--bl-reading-transition:0px;--bl-progressive-edge-mask:',
    );
    const stops = [...block.matchAll(/rgba\(0, 0, 0, ([0-9.]+)\) (max\([^)]*\)\)|100%)/g)];
    expect(stops).toHaveLength(17);
    const alphas = stops.map((m) => Number(m[1]));
    expect(alphas[0]).toBe(1);
    expect(alphas[16]).toBe(0);
    expect(alphas[8]).toBeCloseTo(0.5, 3);
    // Flat where it starts and where it ends: the first and the last step are the smallest.
    const steps = alphas.slice(1).map((a, i) => (alphas[i] as number) - a);
    expect(Math.max(...steps)).toBeLessThan(0.1);
    expect(steps[0]).toBeLessThan(0.02);
    expect(steps[15]).toBeLessThan(0.02);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    // The last stop is the box's foot, and no stop is placed past it.
    expect(stops[16]?.[2]).toBe('100%');
    expect(block).not.toMatch(/calc\(100% \+/);
    // Each stop is `max(p%, calc(100% - Npx))`, the ramp's N never more than 48: a box shorter than 48 is all ramp.
    for (const m of block.matchAll(/max\(([0-9.]+)%, calc\(100% - ([0-9.]+)px\)\)/g)) {
      expect(Number(m[2])).toBeLessThanOrEqual(48);
    }
    expect(stops[0]?.[2]).toBe('max(0%, calc(100% - 48px))');
  });

  it('fades the foreground inside the box and never past the row', () => {
    const block = topBlock(sheet, '--bl-top-edge-ramp:');
    expect(block).toContain('--bl-top-edge-ramp: min(48px, var(--bl-reading-top, 0px))');
    const mask = block.slice(block.indexOf('--bl-foreground-top-mask:'));
    // Nothing is added to the box's height: no `+ 48px`, no position past `--bl-reading-top`.
    expect(mask).not.toMatch(/\+\s*48px/);
    expect(mask).not.toMatch(/--bl-reading-top, 0px\)\s*\+/);
    expect(
      mask.endsWith('rgba(0,0,0,1) var(--bl-reading-top, 0px)') ||
        /rgba\(0,0,0,1\) var\(--bl-reading-top, 0px\)\)/.test(mask),
    ).toBe(true);
    const stops = [
      ...mask.matchAll(
        /rgba\(0,0,0,([0-9.]+)\) (var\(--bl-reading-top, 0px\)|calc\(var\(--bl-reading-top, 0px\) - var\(--bl-top-edge-ramp\) \* ([0-9.]+)\))/g,
      ),
    ];
    expect(stops).toHaveLength(17);
    for (const box of [104, 98, 74, 56, 30]) {
      const ramp = Math.min(48, box);
      const at = stops.map((m) => (m[3] === undefined ? box : box - ramp * Number(m[3])));
      expect(at[0]).toBeCloseTo(box - ramp, 5); // clear over the status bar and the cutout, and the row's start
      expect(at[16]).toBe(box); // whole exactly where the row ends
      for (let i = 1; i < at.length; i++) {
        expect(at[i] as number).toBeGreaterThanOrEqual(at[i - 1] as number);
        expect(at[i] as number).toBeLessThanOrEqual(box);
      }
    }
    // The content's alpha is the blur's covered opacity, turned round: one curve, two layers.
    const alphas = stops.map((m) => Number(m[1]));
    PROGRESSIVE_TOP_EDGE_STOPS.forEach(([, covered], i) => {
      expect(alphas[i]).toBeCloseTo(1 - covered, 3);
    });
  });

  it('spreads the bottom edge over its whole length: the same smoothstep, flat at both ends, no faint tail', () => {
    const mask = bottomEdgeForegroundMask();
    expect(sheet).toContain(`--bl-foreground-bottom-mask: ${mask}`);
    // Clear over the bar, whole at the far end of the 72, and nothing in between is more than a smoothstep away from a straight fade at its ends.
    const alphas = [...mask.matchAll(/rgba\(0,0,0,([0-9.]+)\)/g)].map((m) => Number(m[1]));
    expect(alphas[0]).toBe(0);
    expect(alphas[alphas.length - 1]).toBe(1);
    expect(alphas[1]!).toBeLessThan(0.02);
    expect(alphas[alphas.length - 2]!).toBeGreaterThan(0.98);
    expect(mask).toContain(`calc(var(--bl-reading-bottom, 0px) + ${PROGRESSIVE_BOTTOM_EDGE_LENGTH}px)`);
  });
});

it('keeps the blur and the box on the toolbar: its ::before covers the toolbar and nothing past it', () => {
  const css = flat(nodes);
  // The ::before is `inset: 0 0 calc(-1 * var(--bl-reading-transition))`: a top toolbar's variable is 0px, so its tail is 0.
  expect(css).toContain('inset: 0 0 calc(-1 * var(--bl-reading-transition));');
  // The toolbar's box starts at the screen's top and holds the safe-area inset it owes (`top-edge-inset.test.ts`).
  expect(css).toContain('.bl-top-toolbar { padding-top: var(--bl-top-inset, 0px); }');
  // A reduced-transparency preference still draws neither the blur nor the fade.
  expect(css).toMatch(
    /prefers-reduced-transparency: reduce\) \{ \.bl-top-toolbar:not\(\[data-scroll-edge="none"\]\)::before/,
  );
});

it('the top edge is its own smoothstep and the shared (bottom) stops are not touched', () => {
  expect(PROGRESSIVE_EDGE_STOPS).toEqual([
    [0, 1],
    [0.2, 0.9],
    [0.5, 0.5],
    [0.8, 0.2],
    [1, 0],
  ]);
  expect(PROGRESSIVE_TOP_EDGE_STOPS[0]).toEqual([0, 1]);
  expect(PROGRESSIVE_TOP_EDGE_STOPS[16]).toEqual([1, 0]);
  PROGRESSIVE_TOP_EDGE_STOPS.forEach(([t, covered]) => {
    expect(covered).toBeCloseTo(1 - t * t * (3 - 2 * t), 4);
  });
});
