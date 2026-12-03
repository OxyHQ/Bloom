/** @jest-environment node */
import { minify } from '../../scripts/dom/minify';

it('keeps descendant and sibling combinators, spaces required by calc and quoted content', () => {
  const compact = minify(`
    :is(.title, .caption) :is(.text, .label) { width: calc(100% + var(--gap)); }
    .primary + .secondary { content: "Keep: two  spaces"; }
  `);
  expect(compact).toContain(':is(.title,.caption) :is(.text,.label)');
  expect(compact).toContain('calc(100% + var(--gap))');
  expect(compact).toContain('.primary+.secondary');
  expect(compact).toContain('"Keep: two  spaces"');
});
