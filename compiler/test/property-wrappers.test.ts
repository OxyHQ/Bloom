/**
 * Swift's property wrappers: reads and writes go through the wrapper's `wrappedValue` (a struct's
 * property, a class's, a local), `$x` is its `projectedValue`, and two compose in Swift's order.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/PropertyWrappers.bloom') as {
  wrappersRun: () => [number, number, number, number];
};

it("writes and reads through each property wrapper's wrappedValue", () => {
  expect(m.wrappersRun()).toEqual([10, 10, 3, 4]);
});
