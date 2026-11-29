/** Swift's `mutating func`: the call changes the `var`, and a copy taken before keeps its value. */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Mutating.bloom') as {
  mutatingRun: () => [number, number, number, string[]];
};

it('changes the var a mutating member is called on, as a value', () => {
  expect(m.mutatingRun()).toEqual([0, 2, 7, ['+2', '+5']]);
});
