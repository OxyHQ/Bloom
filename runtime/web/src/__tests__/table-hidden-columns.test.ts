/** @jest-environment jsdom */
// `TableColumn(…).hiddenBelow(w)` (`table.ts`, `table.css`): a column that drops out when the table itself is narrower than `w`, decided by
// CSS. Every table is an inline-size container; the first column asking for a width writes that width's one container query rule of the
// page (`--bl-below-<w>-track: 0px`, `--bl-below-<w>-display: none` on the grid), the column's track reads the first with its own as
// the fallback, and its cells' display (`--bl-tc-display-<n>`, each cell in its own column's track) reads the second. jsdom has no
// container queries, so the rule and the properties are what is checked.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { m$hiddenBelow, m$share, m$width } from '../modifiers';
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '../table';

function files(): HTMLElement {
  return Table(
    TableHeader(
      m$share(TableColumn('Name'), 2),
      m$hiddenBelow(m$width(TableColumn('Uploaded'), '150'), '480'),
      m$hiddenBelow(m$width(TableColumn('Size'), '104'), '480'),
      m$width(TableColumn(''), '56'),
    ),
    TableBody(
      TableRow(TableCell('report.pdf'), TableCell('Dec 18'), TableCell('2 MB'), TableCell('…')),
    ),
  );
}

test('a hidden-below column reads its width’s properties, its own track and display the fallbacks', () => {
  const grid = files().querySelector<HTMLElement>('.bl-table-grid')!;
  expect(grid.style.getPropertyValue('--bl-table-cols')).toBe(
    'minmax(0, 2fr) var(--bl-below-480px-track, 150px) var(--bl-below-480px-track, 104px) 56px',
  );
  expect(grid.style.getPropertyValue('--bl-tc-display-2')).toBe(
    'var(--bl-below-480px-display, flex)',
  );
  expect(grid.style.getPropertyValue('--bl-tc-display-3')).toBe(
    'var(--bl-below-480px-display, flex)',
  );
  // The columns that stay have no display of their own to read.
  expect(grid.style.getPropertyValue('--bl-tc-display-1')).toBe('');
  expect(grid.style.getPropertyValue('--bl-tc-display-4')).toBe('');
});

test('each width is one container query rule of the page, however many columns and tables ask for it', () => {
  files();
  files();
  const sheets = document.head.querySelectorAll('style[data-bloom-table-widths]');
  expect(sheets).toHaveLength(1);
  const rules = sheets[0]!.textContent!.trim().split('\n');
  expect(rules).toEqual([
    '@container bl-table (width < 480px) { .bl-table-grid { --bl-below-480px-track: 0px; --bl-below-480px-display: none; } }',
  ]);
});

test('the table is its own container, and every cell of the first twelve sits in its column and reads its display', () => {
  const css = readFileSync(join(__dirname, '..', 'table.css'), 'utf8');
  expect(css).toContain('container: bl-table / inline-size;');
  for (let n = 1; n <= 12; n++) {
    expect(css).toContain(
      `.bl-table-row > .bl-table-cell:nth-child(${n}) {\n  grid-column: ${n};\n  display: var(--bl-tc-display-${n}, flex);\n}`,
    );
  }
});
