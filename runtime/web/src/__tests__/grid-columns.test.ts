/** @jest-environment jsdom */
// `Grid(…).flow(.columns)` on the DOM (`grid-columns.ts`): one stack per column, cell `i` in column `i % k` (k: the tracks CSS chose,
// never more than the cells), each spanning a 1px row per pixel it is tall plus the gap to the next cell of its column. jsdom has no
// layout, so the tracks, the gap and the heights are given here, and the `ResizeObserver` is one the test fires.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Grid, m$flow, mount, Text, VStack } from '../index';

let fire: (() => void) | undefined;
class FakeResizeObserver {
  constructor(private readonly run: () => void) {
    fire = () => this.run();
  }
  observe(): void {}
  disconnect(): void {}
}

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

const heights = [120, 40, 80, 60, 30];
let tracks = '340px 340px';

beforeEach(() => {
  (window as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  const real = window.getComputedStyle;
  jest
    .spyOn(window, 'getComputedStyle')
    .mockImplementation((e: Element) =>
      (e as HTMLElement).classList?.contains('bl-grid')
        ? ({ gridTemplateColumns: tracks, columnGap: '16px' } as CSSStyleDeclaration)
        : real(e),
    );
});

afterEach(() => {
  jest.restoreAllMocks();
});

function cellsOf(grid: HTMLElement): HTMLElement[] {
  const cells = Array.from(grid.children) as HTMLElement[];
  cells.forEach((cell, i) => {
    cell.getBoundingClientRect = () => ({ height: heights[i] }) as DOMRect;
  });
  return cells;
}

test('every k-th cell goes to one column, each spanning its height and the gap below it', () => {
  tracks = '340px 340px';
  const { host, dispose } = mounted(() =>
    m$flow(Grid(...heights.map((h) => VStack(Text(String(h))))), 'columns'),
  );
  const grid = host.querySelector('.bl-grid') as HTMLElement;
  expect(grid.classList.contains('bl-grid-colflow')).toBe(true);
  expect(grid.style.rowGap).toBe('0px');
  const cells = cellsOf(grid);
  fire?.();
  expect(cells.map((c) => c.style.gridColumn)).toEqual(['1', '2', '1', '2', '1']);
  // The last cell of each column has no gap below it.
  expect(cells.map((c) => c.style.gridRowEnd)).toEqual([
    'span 136',
    'span 56',
    'span 96',
    'span 60',
    'span 30',
  ]);
  dispose();
});

test('one track is one stack, and fewer cells than tracks are that many columns', () => {
  tracks = '700px';
  const one = mounted(() => m$flow(Grid(VStack(Text('a')), VStack(Text('b'))), 'columns'));
  const a = cellsOf(one.host.querySelector('.bl-grid') as HTMLElement);
  fire?.();
  expect(a.map((c) => c.style.gridColumn)).toEqual(['1', '1']);
  one.dispose();
  tracks = '200px 200px 200px 0px';
  const few = mounted(() => m$flow(Grid(VStack(Text('a')), VStack(Text('b'))), 'columns'));
  const b = cellsOf(few.host.querySelector('.bl-grid') as HTMLElement);
  fire?.();
  expect(b.map((c) => c.style.gridColumn)).toEqual(['1', '2']);
  few.dispose();
});

test('rows again undoes the columns', () => {
  tracks = '340px 340px';
  const { host, dispose } = mounted(() => m$flow(Grid(VStack(Text('a'))), 'rows'));
  expect(host.querySelector('.bl-grid-colflow')).toBeNull();
  dispose();
});

test('the CSS: 1px rows, dense placement, each cell at the top of its span', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
  expect(css).toContain(
    '.bl-grid.bl-grid-colflow {\n  grid-auto-rows: 1px;\n  grid-auto-flow: row dense;\n}',
  );
  expect(css).toContain('.bl-grid-colflow > * {\n  align-self: start;\n}');
});
