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
  tally: (words: readonly string[]) => Readonly<Record<string, number>>;
  remember: (key: string, value: string) => Readonly<Record<string, string>>;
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

it('writes "__proto__" as a key, never as the prototype', () => {
  const counts = m.tally(['__proto__', 'a', '__proto__']);
  expect(Object.keys(counts).sort()).toEqual(['__proto__', 'a']);
  expect(Object.getPrototypeOf(counts)).toBe(Object.prototype);
  expect(m.countOf(counts, '__proto__')).toBe(2);
  const table = m.remember('__proto__', 'p');
  expect(Object.getPrototypeOf(table)).toBe(Object.prototype);
  expect(Object.prototype.hasOwnProperty.call(table, '__proto__')).toBe(true);
  expect(table.old).toBe('none');
});
