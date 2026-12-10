/** @jest-environment jsdom */
// A list's rows are as wide as the list, the column the screen gives it (a grid of media spans a wide page); `.contentMaxWidth(n)`
// is the list's own reading column, every row at most `n` and centred (a chat's). No width is fixed in the stylesheet.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Text, VirtualList, m$contentMaxWidth } from '../index';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');

describe("a VirtualList's rows", () => {
  it('are capped only by the list, never by a width of the stylesheet', () => {
    const rule = css.slice(css.indexOf('.bl-vlist-body > *,'), css.indexOf('.bl-vlist-row {'));
    expect(rule).toContain('max-width: var(--bl-vlist-column, none);');
    expect(rule).toContain('margin-inline: auto;');
    expect(rule).not.toMatch(/\d+px/);
  });

  it('take the list its whole width with no `.contentMaxWidth`', () => {
    const list = VirtualList(['a'], ({ item }) => Text(item));
    expect(list.style.getPropertyValue('--bl-vlist-column')).toBe('');
  });

  it('keep to `.contentMaxWidth(n)`, and to the whole width again for `none`', () => {
    const list = m$contentMaxWidth(
      VirtualList(['a'], ({ item }) => Text(item)),
      664,
    );
    expect(list.style.getPropertyValue('--bl-vlist-column')).toBe('664px');
    const open = m$contentMaxWidth(
      VirtualList(['a'], ({ item }) => Text(item)),
      'none',
    );
    expect(open.style.getPropertyValue('--bl-vlist-column')).toBe('');
  });
});
