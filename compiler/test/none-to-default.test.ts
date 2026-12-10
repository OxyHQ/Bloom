/**
 * An explicit `none` given to a parameter with a default is `none` on the web, as in Swift and on Android, never the default
 * (Bloom #1730): JS applies a default parameter for `undefined`, so the call writes `null` and the function reads it as `none`.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

// Required, not imported: see bloom.cost.test.tsx.
const m = require('./bloom/none-to-default.bloom') as {
  keyLeftOut: () => string | undefined;
  keyNone: () => string | undefined;
  keyGiven: () => string | undefined;
  keyOf: (given?: string) => string | undefined;
  nothingNone: () => string | undefined;
  boxed: (n: number) => number | undefined;
  greetNone: () => string;
  greetLeftOut: () => string;
  action: (kind: string, key?: string | null) => { kind: string; key?: string };
};

it('takes the default only for an argument left out', () => {
  expect(m.keyLeftOut()).toBe('pk_test_abc');
  expect(m.keyNone()).toBeUndefined();
  expect(m.keyGiven()).toBe('pk_live');
});

it('passes an optional that is none as none, and one that holds a value as that value', () => {
  expect(m.keyOf(undefined)).toBeUndefined();
  expect(m.keyOf('pk_x')).toBe('pk_x');
});

it('reads the null a call writes as none in the body, never as null', () => {
  expect(m.keyNone()).not.toBeNull();
  expect(m.action('k', null).key).toBeUndefined();
  expect(m.action('k').key).toBe('pk_test_abc');
});

it('is the same either way where the default is none', () => {
  expect(m.nothingNone()).toBeUndefined();
});

it("types a generic parameter's none", () => {
  expect(m.boxed(3)).toBeUndefined();
});

it("does the same for a method's defaulted parameter", () => {
  expect(m.greetNone()).toBe('Ada');
  expect(m.greetLeftOut()).toBe('Ada!');
});
