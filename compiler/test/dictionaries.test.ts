/**
 * Swift's `Dictionary<Key: Hashable, Value>` and `Set<Element: Hashable>`: a key is found by
 * Bloom's `==` (a struct by its fields, a payload enum by its case and payload), `Double` keys
 * as Swift's, and a write in place where nothing else holds the dictionary.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Dictionaries.bloom') as {
  cells: () => [string, number, boolean, number];
  doubles: () => [number, number, boolean];
  shared: () => [number, number];
  tones: (n: number) => number;
  stringKeys: () => [number, Record<string, number>, Record<string, number>];
};

it('finds a struct or a payload-enum key by ==', () => {
  expect(m.cells()).toEqual(['b', 1, true, 9]);
});

it('keys Double as Swift does', () => {
  expect(m.doubles()).toEqual([1, 3, true]);
});

it('copies a shared dictionary before it changes', () => {
  expect(m.shared()).toEqual([1, 2]);
});

it("writes a class's private [Double: Int] cache in place", () => {
  const start = performance.now();
  expect(m.tones(20000)).toBeGreaterThan(0);
  expect(performance.now() - start).toBeLessThan(1000);
});

it('passes a [String: V] to a generic [K: V], and takes it back as an object', () => {
  const [found, kept, counts] = m.stringKeys();
  expect(found).toBe(2);
  expect(kept).toEqual({ b: 2 });
  expect(counts).toEqual({ a: 2, c: 1 });
});
