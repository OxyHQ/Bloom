/** @jest-environment jsdom */
// A run inside a text wraps as the text does (`nodes.css`): under `.lineLimit(1)` the text is `nowrap` with its ellipsis, and a run
// of its own `pre-wrap` broke that one line into several. jsdom has no layout: the rule is checked here, the line count in a browser.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ');

test('a run inside a text inherits its wrapping', () => {
  const rule =
    /:is\(\.bl-text, \.bl-raw\) \.bl-text, :is\(\.bl-text, \.bl-raw\) \.bl-raw \{([^}]*)\}/.exec(
      css,
    )?.[1] ?? '';
  expect(rule).toContain('white-space: inherit;');
  expect(rule).toContain('overflow-wrap: inherit;');
});
