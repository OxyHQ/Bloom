/** Swift's protocol extensions: statically dispatched over the conforming type, a default
 * standing in for a requirement a conformer lacks, the conformer's own member winning. */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/ProtocolExtensions.bloom') as {
  runProtocolExtensions: () => string[];
};

it('dispatches over the conforming type', () => {
  expect(m.runProtocolExtensions()).toEqual(['[a]', '#b', 'A', '★ a', 'B#b', 'A[a]', 'B#b']);
});
