/**
 * Swift's constrained extension of a generic type (`extension Shelf where T: Stack`), its members
 * typed by the stack's `Item`, and methods told apart by their labels alone.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/ConstrainedMembers.bloom') as {
  constrainedRun: () => [string[], string[], number];
};

it("gives a constrained extension's members and each labelled overload", () => {
  expect(m.constrainedRun()).toEqual([['A', 'B', 'C'], ['~x', '=y'], 2 + 6 + 2 + 3]);
});
