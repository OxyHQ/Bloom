/**
 * Labelled tuples (arrays in TS), a dictionary's and a set's sequence methods, `[T]()` and `Set`'s
 * mutating members, which change an owned `var` in place and never the value it was copied from.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Spot = { x: number; y: number };

const m = require('./packages/format-app/Sources/App/Tuples.bloom') as {
  tupleBounds: (xs: number[]) => [number, number];
  tupleDictionary: (d: Record<string, number>) => [string[], Record<string, number>, number];
  tupleSpots: () => [number, number, boolean, Spot | undefined];
};

it('gives a labelled tuple as an array', () => {
  expect(m.tupleBounds([3, 1, 4])).toEqual([1, 4]);
});

it("reads a dictionary's elements as (key, value) pairs", () => {
  const [names, big, sum] = m.tupleDictionary({ b: 2, a: 3, c: 1 });
  expect(names).toEqual(['a', 'b']);
  expect(big).toEqual({ a: 3, b: 2 });
  expect(sum).toBe(4);
});

it('changes a set in place, hashing structs by value, and leaves its copy', () => {
  const [before, after, filtered, gone] = m.tupleSpots();
  expect(before).toBe(2);
  expect(after).toBe(1);
  expect(filtered).toBe(true);
  expect(gone).toEqual({ x: 2, y: 3 });
});
