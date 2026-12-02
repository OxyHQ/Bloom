/**
 * `JSONValue.null`: JSON's `null` as a Bloom value. It stays `null` in a list (a TanStack query
 * key, whose prefix match tells `null` from `undefined`) and in an object, where `none` is absent.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/JsonNulls.bloom') as {
  nullKey: (id: string | undefined) => readonly unknown[];
  nullMember: () => string;
  nullKind: () => boolean;
};

it('is null, not undefined', () => {
  expect(m.nullKey(undefined)).toEqual(['metrics', null]);
  expect(m.nullKey(undefined)[1]).toBeNull();
  expect(m.nullKey('p1')).toEqual(['metrics', 'p1']);
  expect(m.nullMember()).toBe('{"cursor":null}');
  expect(m.nullKind()).toBe(true);
});
