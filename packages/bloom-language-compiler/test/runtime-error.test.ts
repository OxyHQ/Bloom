/**
 * `RuntimeError(message:)` and `fatal(_:)` throw a JS `Error` named `RuntimeError`: TS code that
 * catches what Bloom throws (a react-query `onError`, `instanceof Error`) reads it as one, while
 * Bloom still reads its `message` and compares it as a value.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/format-app/Sources/App/RuntimeErrors.bloom') as {
  runtimeFailing: () => number;
  runtimeImpossible: () => number;
  runtimeDescribed: () => string;
  runtimeErrorsEqual: () => boolean;
  runtimeErrorAsError: () => string;
  loadErrorMessageLength: () => number;
};

const thrown = (f: () => unknown): unknown => {
  try {
    f();
  } catch (error) {
    return error;
  }
  throw new Error('it did not throw');
};

it('throws a JS Error, with its message and a stack', () => {
  const error = thrown(m.runtimeFailing);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).name).toBe('RuntimeError');
  expect((error as Error).message).toBe('Cancelled directory request');
  expect(typeof (error as Error).stack).toBe('string');
  const fatal = thrown(m.runtimeImpossible);
  expect(fatal).toBeInstanceOf(Error);
  expect((fatal as Error).message).toBe('unreachable here');
});

it('is read by Bloom as before', () => {
  expect(m.runtimeDescribed()).toBe('Cancelled directory request');
  expect(m.runtimeErrorsEqual()).toBe(true);
  expect(m.runtimeErrorAsError()).toBe('as an Error');
});

it('reads a message and a name off any Error, a fieldless enum case among them', () => {
  // `LoadError.offline` is the string "offline": its message and its name are its case.
  expect(m.loadErrorMessageLength()).toBe('offline'.length * 2);
});
