/**
 * Swift's `static var`: its file writes it, another reads its current value, and a list read from
 * it is a value (a later write in place never reaches the copy).
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const vars = require('./packages/format-app/Sources/App/StaticVars.bloom') as {
  ticketReset: () => void;
};
const run = require('./packages/format-app/Sources/App/Statics.bloom') as {
  ticketRun: () => [number, number, string[], number, string[]];
};

it("reads a static var's current value from another file", () => {
  vars.ticketReset();
  const [first, second, snapshot, issued, log] = run.ticketRun();
  expect([first, second, issued]).toEqual([1, 2, 2]);
  expect(snapshot).toEqual(['a']);
  expect(log).toEqual(['a', 'b']);
  vars.ticketReset();
  expect(run.ticketRun()[0]).toBe(1);
});
