/**
 * Swift's subscripts: `x[a, b]` calls the getter and `x[a, b] = v` the setter, a struct's on a copy
 * (a value kept from before does not change) and a class's in place.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Subscripts.bloom') as {
  subscriptRun: () => [number, number, string];
};

it('reads and writes through a subscript, a struct as a value', () => {
  expect(m.subscriptRun()).toEqual([7, 0, 'x']);
});
