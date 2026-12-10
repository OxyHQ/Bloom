/**
 * Swift's `Comparable`: a `static func <` orders a type (`>`, `<=`, `>=` through it, `sorted()`,
 * `max()`), and an enum of plain cases declared `Comparable` is ordered by its cases.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Comparables.bloom') as {
  comparableRun: () => [string[], string, boolean[], string[]];
  comparableGenericRun: () => [number, string, string, string];
};

it('orders by static func <, and an enum by its cases', () => {
  const [sorted, top, ops, priorities] = m.comparableRun();
  expect(sorted).toEqual(['1.2', '1.5', '2.0']);
  expect(top).toBe('2.0');
  expect(ops).toEqual([true, false, true, true, true]);
  expect(priorities).toEqual(['low', 'medium', 'high']);
});

it('gives a generic T: Comparable its own <', () => {
  expect(m.comparableGenericRun()).toEqual([3, 'c', '2.0', 'high']);
});
