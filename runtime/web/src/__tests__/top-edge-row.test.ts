import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  PROGRESSIVE_BOTTOM_EDGE_LENGTH,
  PROGRESSIVE_EDGE_STOPS,
  PROGRESSIVE_TOP_EDGE_STOPS,
  PROGRESSIVE_TOP_EDGE_TAIL,
} from '../../design-tokens/progressive-edge';
import { DOM_STRUCTURE } from '../structure.generated';
import { STYLESHEET } from '../styles.generated';

// The top toolbar's edge effect (a gradient of the surface under a floating top toolbar, no blur) lives inside the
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
    expect(sheet).toContain('.bl-top-toolbar{--bl-reading-transition:0px;--bl-edge-fade:');
    // The bottom edge fades over its own, longer length (a banner's fade spread over 72, not trailing off in a faint tail).
    expect(PROGRESSIVE_BOTTOM_EDGE_LENGTH).toBe(72);
    expect(sheet).toContain(
      `.bl-screen-bottom-toolbar,.bl-bottom-bar{--bl-reading-transition:${PROGRESSIVE_BOTTOM_EDGE_LENGTH}px;--bl-edge-fade:`,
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

  it('fades the surface on a smoothstep that arrives at nothing exactly on the box foot', () => {
    const block = topBlock(sheet, '.bl-top-toolbar{--bl-reading-transition:0px;--bl-edge-fade:');
    const stops = [
      ...block.matchAll(
        /calc\(var\(--bl-edge-fade-alpha, 1\) \* ([0-9.]+)%\), transparent\) (max\([^)]*\)\)|100%)/g,
      ),
    ];
    expect(stops).toHaveLength(25);
    const alphas = stops.map((m) => Number(m[1]) / 100);
    // The surface the edge sits on, the scope's, else the page's: no blur, no mask.
    expect(block).toContain('var(--bl-edge-canvas,var(--bloom-surface,var(--background)))');
    expect(alphas[0]).toBe(1);
    expect(alphas[24]).toBe(0);
    expect(alphas[8]).toBeCloseTo(0.95703, 4);
    // The title centres are 30 or 34px above the foot of the toolbar.
    expect(alphas[6]).toBeGreaterThan(0.99);
    expect(alphas[5]).toBeGreaterThan(0.997);
    // Flat where it starts and where it ends: the first and the last step are the smallest.
    const steps = alphas.slice(1).map((a, i) => (alphas[i] as number) - a);
    expect(Math.max(...steps)).toBeLessThan(0.1);
    expect(steps[0]).toBeLessThan(0.02);
    expect(steps[23]).toBeLessThan(0.024);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    // The last stop is the box's foot, and no stop is placed past it.
    expect(stops[24]?.[2]).toBe('100%');
    expect(block).not.toMatch(/calc\(100% \+/);
    // Each stop is the same fraction of the active ramp, capped at the height of the box.
    for (const [i, stop] of stops.slice(0, 24).entries()) {
      const t = i <= 8 ? i / 16 : (i + 8) / 32;
      expect(stop[2]).toBe(`max(${t * 100}%, calc(100% - ${48 * (1 - t)}px))`);
    }
  });

  it("masks no content: the bars' own layers are the edge, so nothing is faded in the content's coordinates", () => {
    expect(sheet).not.toContain('--bl-foreground-top-mask');
    expect(sheet).not.toContain('--bl-foreground-bottom-mask');
  });
});

it('keeps the edge and the box on the toolbar: its ::before covers the toolbar and nothing past it, a gradient and no blur', () => {
  const css = flat(nodes);
  // The ::before is `inset: 0 0 calc(-1 * var(--bl-reading-transition))`: a top toolbar's variable is 0px, so its tail is 0.
  expect(css).toContain('inset: 0 0 calc(-1 * var(--bl-reading-transition));');
  // The toolbar's box starts at the screen's top and holds the safe-area inset it owes (`top-edge-inset.test.ts`).
  expect(css).toContain('.bl-top-toolbar { padding-top: var(--bl-top-inset, 0px); }');
  // The layer is the surface's gradient: nothing of it reads the backdrop or masks a blur (a reduced-transparency preference keeps it, an opaque fade).
  expect(css).toContain('background-image: var(--bl-edge-fade);');
  expect(css).not.toContain('--bl-progressive-edge');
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
  expect(PROGRESSIVE_TOP_EDGE_STOPS[24]).toEqual([1, 0]);
  PROGRESSIVE_TOP_EDGE_STOPS.forEach(([t, covered]) => {
    expect(covered).toBeCloseTo(1 - t ** 6 * (3 - 2 * t ** 3), 4);
  });
});
