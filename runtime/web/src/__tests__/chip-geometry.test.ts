/** @jest-environment node */
// A chip's rungs are the kit's `CHIP_GEOMETRY` (`src/chip/shared.ts`): the default `md` is 24 tall with 6 at its
// sides, a filter row's `xl` is 32 with 12, and only an outlined or an inverted pill draws a stroke.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');

describe('the chip rungs', () => {
  it('default to md: 24 tall, 6 at the sides, 4 to a 16 glyph, body-medium, no stroke', () => {
    for (const declaration of [
      '--bl-chip-h: 24px;',
      '--bl-chip-pad: 6px;',
      '--bl-chip-gap: 4px;',
      '--bl-chip-icon: 16px;',
      '--bl-chip-font: 14px;',
      '--bl-chip-lh: 20px;',
      'border: 0 solid transparent;',
    ]) {
      expect(css).toMatch(
        new RegExp(`\\.bl-chip \\{[^}]*${declaration.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      );
    }
  });

  it('step to 28 at lg, 32 with 12 and 8 at xl, 44 with 16, 8 and an 18 glyph at 2xl', () => {
    expect(css).toContain('.bl-chip-lg { --bl-chip-h: 28px; }');
    expect(css).toContain(
      '.bl-chip-xl { --bl-chip-h: 32px; --bl-chip-pad: 12px; --bl-chip-gap: 8px; }',
    );
    expect(css).toContain(
      '.bl-chip-2xl { --bl-chip-h: 44px; --bl-chip-pad: 16px; --bl-chip-gap: 8px; --bl-chip-icon: 18px; min-width: 48px; justify-content: center; }',
    );
  });

  it('draw a stroke only outlined or inverted', () => {
    expect(css).toMatch(/\.bl-chip-outline \{[^}]*border-width: 1px;/);
    expect(css).toMatch(/\.bl-chip-inverted \{[^}]*border-width: 1px;/);
  });
});
