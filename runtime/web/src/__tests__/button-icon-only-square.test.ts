// An icon-only button is the kit's square (`Button.tsx`'s `isSquare`: `iconOnly`, or an icon and no children): as wide as it is high, with
// no side padding, and its painted layers square too under a finger, unless it fills, grows or supplies both dimensions.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Whitespace folded (the formatter breaks a long selector over lines), and no space inside parentheses.
const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')
  .replace(/\s+/g, ' ')
  .replace(/\( /g, '(')
  .replace(/ \)/g, ')');
const SQUARE =
  '.bl-button:is(.bl-button-icon-only, :has(> .bl-button-label > .bl-icon:only-child)):not(.bl-fill-w, .bl-wide, [data-grows])';

test('an icon-only button is as wide as it is high, with no side padding', () => {
  const rule = css.slice(css.indexOf(`${SQUARE} {`));
  const body = rule.slice(0, rule.indexOf('}'));
  expect(body).toContain('aspect-ratio: 1');
  expect(body).toContain('padding: 0');
});

test('touch material is square by default and respects an explicit width and height', () => {
  const layers = SQUARE.replace('[data-grows]', '.bl-w.bl-own-h, [data-grows]');
  expect(css).toContain(`${layers}::before,`);
  expect(css).toContain(`${layers}::after {`);
});
