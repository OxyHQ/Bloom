/**
 * Swift's collection API: `reduce(into:)` changes a copy of its initial value, `contains(where:)`
 * asks a predicate, an array literal is a `Set` where one is expected, and `Int.max` is JS's
 * greatest safe integer.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Collections.bloom') as {
  collectionsRun: (words: string[]) => [Record<string, number>, number, boolean, number, boolean];
};

it('reduces into a copy, and reads Swift collection members', () => {
  const [counts, startCount, long, unique, big] = m.collectionsRun(['ab', 'ab', 'word']);
  expect(counts).toEqual({ seed: 1, ab: 2, word: 1 });
  expect(startCount).toBe(1);
  expect(long).toBe(true);
  expect(unique).toBe(2);
  expect(big).toBe(true);
});
