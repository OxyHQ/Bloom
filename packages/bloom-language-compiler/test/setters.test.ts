/** Computed properties with `get` and `set`: value semantics for a struct, in place for a class. */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Setters.bloom') as {
  runSetters: () => string[];
};

it('writes a struct back and a class in place', () => {
  expect(m.runSetters()).toEqual(['a b', 'Ada Lovelace!', 'Lovelace!', '0', '7']);
});
