/**
 * A `[String: V]` subscript reads the dictionary's own keys: a key its prototype has
 * (`constructor`, `__proto__`, `toString`) is `none`, as in Swift, not `Object`'s member.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/OwnKeys.bloom') as {
  colorOf: (key: string) => string | undefined;
  countOf: (counts: Readonly<Record<string, number>>, key: string) => number;
  hasKey: (counts: Readonly<Record<string, number>> | undefined, key: string) => boolean;
};

it('reads only its own keys', () => {
  expect(m.colorOf('plum')).toBe('#7C3AED');
  for (const key of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'missing'])
    expect([key, m.colorOf(key)]).toEqual([key, undefined]);
  expect(m.countOf({ a: 2 }, 'a')).toBe(2);
  expect(m.countOf({ a: 2 }, 'valueOf')).toBe(0);
  expect(m.hasKey({ a: 1 }, 'a')).toBe(true);
  expect(m.hasKey({ a: 1 }, 'constructor')).toBe(false);
  expect(m.hasKey(undefined, 'a')).toBe(false);
});
