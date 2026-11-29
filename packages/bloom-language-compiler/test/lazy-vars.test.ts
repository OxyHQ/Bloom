/**
 * Swift's `lazy var`: its value is computed on the first read only, and a write replaces it.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/LazyVars.bloom') as {
  lazyRun: (entries: number[]) => [number, number, number, number];
};

it('computes a lazy var once, on its first read', () => {
  expect(m.lazyRun([1, 2, 3])).toEqual([6, 6, 100, 1]);
});
