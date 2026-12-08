/**
 * Swift's ranges: `a..<b` is a `Range<Int>` and `a...b` a `ClosedRange<Int>`, `{ lowerBound,
 * upperBound }` at run time. Their members read the bounds, a `for` counts, a sequence member
 * and `Array(r)` build the array once, and a range of indices slices an array.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Bounds = { lowerBound: number; upperBound: number };

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/Ranges.bloom') as {
  halfOpen: (a: number, b: number) => Bounds;
  closed: (a: number, b: number) => Bounds;
  rangeFacts: (r: Bounds) => number[];
  closedFacts: (r: Bounds) => number[];
  holds: (r: Bounds, x: number) => boolean;
  holdsClosed: (r: Bounds, x: number) => boolean;
  unit: (x: number) => boolean;
  early: (s: string) => boolean;
  walked: (r: Bounds) => number[];
  squares: (r: Bounds) => number[];
  evens: (n: number) => number[];
  listed: (r: Bounds) => number[];
  indexed: (xs: string[]) => number[];
  pairs: (n: number) => string[];
  cut: (xs: number[], n: number) => number[][];
  cutBy: (xs: number[], r: Bounds) => number[];
};

it('is a pair of bounds', () => {
  expect(m.halfOpen(2, 5)).toEqual({ lowerBound: 2, upperBound: 5 });
  expect(m.closed(2, 5)).toEqual({ lowerBound: 2, upperBound: 5 });
});

it('counts and reads its ends as Swift does', () => {
  expect(m.rangeFacts(m.halfOpen(2, 5))).toEqual([2, 5, 3, 0, 2, 4]);
  expect(m.rangeFacts(m.halfOpen(3, 3))).toEqual([3, 3, 0, 1, -1, -1]);
  expect(m.closedFacts(m.closed(2, 5))).toEqual([4, 0, 2, 5]);
  expect(m.closedFacts(m.closed(3, 3))).toEqual([1, 0, 3, 3]);
});

it('contains a value between its bounds', () => {
  expect([1, 2, 4, 5].map((x) => m.holds(m.halfOpen(2, 5), x))).toEqual([false, true, true, false]);
  expect(m.holdsClosed(m.closed(2, 5), 5)).toBe(true);
  expect([-0.5, 0, 1, 1.5].map(m.unit)).toEqual([false, true, true, false]);
  expect(['apple', 'mango', 'nut'].map(m.early)).toEqual([true, true, false]);
});

it('is walked as its Ints', () => {
  expect(m.walked(m.closed(2, 4))).toEqual([2, 3, 4]);
  expect(m.squares(m.halfOpen(1, 4))).toEqual([1, 4, 9]);
  expect(m.evens(6)).toEqual([0, 2, 4, 6]);
  expect(m.listed(m.halfOpen(3, 6))).toEqual([3, 4, 5]);
  expect(m.indexed(['a', 'b', 'c'])).toEqual([0, 1, 2]);
  expect(m.pairs(3)).toEqual(['0=1', '1=2', '2=3']);
});

it('slices an array by a range of indices', () => {
  const xs = [10, 11, 12, 13, 14];
  expect(m.cut(xs, 2)).toEqual([
    [11, 12],
    [11, 12],
    [12, 13, 14],
    [10, 11],
    [10, 11, 12],
  ]);
  expect(m.cutBy(xs, m.halfOpen(1, 4))).toEqual([11, 12, 13]);
});
