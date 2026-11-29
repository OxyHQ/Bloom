/**
 * Swift's associated types: a generic function over a protocol's `Item` gives each conformer's
 * own (`Int` of `Scores`, `String` of `Words`).
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/AssociatedTypes.bloom') as {
  basketsRun: () => [number, string[], number];
};

it("calls a generic function with each conformer's associated type", () => {
  expect(m.basketsRun()).toEqual([10, ['ab', 'ab'], 0]);
});
