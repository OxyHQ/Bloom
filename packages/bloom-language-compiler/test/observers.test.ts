/**
 * Swift's property observers: `willSet` sees the new value and `didSet` the old one, around every
 * write but the type's own `init`'s and the setter's (a `didSet` that clamps does not recurse).
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Observers.bloom') as {
  observedRun: () => [number, string[], number, number];
};

it('runs willSet and didSet around each write, but not in init or the setter', () => {
  const [count, log, changes, evens] = m.observedRun();
  expect(count).toBe(10);
  expect(log).toEqual(['will 5', 'did 1', 'will 25', 'did 5', 'items 1']);
  expect(changes).toBe(5);
  expect(evens).toBe(2);
});
