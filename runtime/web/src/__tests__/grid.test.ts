/** @jest-environment jsdom */
// `Grid` on the DOM (Kotlin's `ResponsiveGrid.kt`): equal `auto-fit` columns at least `.minCellWidth` wide, at most `.columns`,
// `.spacing` apart, one full-width column below one cell; and a button's `.stopPropagation()`, whose click never reaches the
// row around it.
import {
  Button,
  Grid,
  HStack,
  m$columns,
  m$fixedColumns,
  m$minCellWidth,
  m$onPress,
  m$spacing,
  m$stopPropagation,
  m$stretchItems,
  Text,
} from '../index';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('a grid is two columns of at least 320 points, 16 apart, by default', () => {
  const grid = Grid(Text('a'), Text('b'), Text('c'));
  expect(grid.style.display).toBe('grid');
  expect(grid.style.getPropertyValue('--bl-grid-columns')).toBe('2');
  expect(grid.style.getPropertyValue('--bl-grid-min')).toBe('320px');
  expect(grid.style.getPropertyValue('--bl-grid-gap')).toBe('16px');
  // auto-fit: a grid with fewer cells than columns collapses the empty tracks; min(100%, …): one full-width column below one cell.
  expect(grid.style.gridTemplateColumns).toContain(
    'repeat(auto-fit, minmax(min(100%, max(var(--bl-grid-min)',
  );
  expect(grid.style.alignItems).toBe('start');
  expect(grid.children).toHaveLength(3);
});

test('columns, minCellWidth and spacing set the rule; stretchItems draws each cell at its row height', () => {
  const grid = m$stretchItems(
    m$spacing(m$minCellWidth(m$columns(Grid(Text('a')), 3), '240'), 'lg'),
  );
  expect(grid.style.getPropertyValue('--bl-grid-columns')).toBe('3');
  expect(grid.style.getPropertyValue('--bl-grid-min')).toBe('240px');
  expect(grid.style.getPropertyValue('--bl-grid-gap')).toBe('16px');
  expect(grid.style.alignItems).toBe('stretch');
  expect(m$minCellWidth(Grid(), 'xl').style.getPropertyValue('--bl-grid-min')).toBe('20px');
  expect(m$columns(Grid(), 0).style.getPropertyValue('--bl-grid-columns')).toBe('1');
});

test('fixedColumns keeps exactly that many equal tracks across the width, the ones a short grid leaves empty', () => {
  // One cell keeps a third of the width: no auto-fit, so the empty tracks never collapse and the cell never stretches.
  const one = m$spacing(m$fixedColumns(Grid(Text('a')), 3), 'xs');
  expect(one.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
  expect(one.style.getPropertyValue('--bl-grid-gap')).toBe('4px');
  expect(one.style.gap).toBe('var(--bl-grid-gap)');
  // columns and minCellWidth set after it leave its tracks as they are.
  const later = m$minCellWidth(m$columns(m$fixedColumns(Grid(Text('a'), Text('b')), 3), 2), '320');
  expect(later.style.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
  expect(m$fixedColumns(Grid(), 0).style.gridTemplateColumns).toBe('repeat(1, minmax(0, 1fr))');
});

test("a button keeps its click from the row's press, with or without stopPropagation", () => {
  const pressed: string[] = [];
  const plain = Button(Text('Open'));
  const stopping = m$stopPropagation(Button(Text('Chat')));
  const row = m$onPress(HStack(plain, stopping), () => pressed.push('row'));
  document.body.appendChild(row);
  stopping.click();
  expect(pressed).toEqual([]);
  // A button with no press of its own is still the innermost control: the row leaves it its click (`inner-press.ts`).
  plain.click();
  expect(pressed).toEqual([]);
  row.remove();
});

test('a button with stopPropagation still runs its own press', () => {
  const pressed: string[] = [];
  const chat = m$onPress(m$stopPropagation(Button(Text('Chat'))), () => pressed.push('chat'));
  const row = m$onPress(HStack(chat), () => pressed.push('row'));
  document.body.appendChild(row);
  chat.click();
  expect(pressed).toEqual(['chat']);
  row.remove();
});

test("a grid's cell is never wider than its track, however long its content's least width", () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
  expect(css).toContain('.bl-grid > * { min-width: 0; }');
});
