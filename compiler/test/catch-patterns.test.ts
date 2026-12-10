/**
 * Swift's `catch Pattern` over an untyped `throws`: `catch ParseError.notANumber(let s)` and
 * `catch let e as ParseError` catch only that enum's values (tested by its cases), and any other
 * error goes on to the next catch.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/CatchPatterns.bloom') as {
  describe: (s: string) => string;
};

it('catches each error by its type and case', () => {
  expect(m.describe('42')).toBe('42');
  expect(m.describe('x')).toBe('not a number: x');
  expect(m.describe('')).toBe('empty');
  expect(m.describe('stop')).toBe('stopped');
});
