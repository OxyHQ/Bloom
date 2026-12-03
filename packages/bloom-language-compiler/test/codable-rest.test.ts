/**
 * `@rest let extra: [String: JSONValue]` (shared types, Oxy's `UserNameResponse`): the keys no
 * other field is coded as. On TS they are the object's own (`{ …named } & { readonly [key: string]:
 * unknown }`), so a TS value with extra keys is the struct as it is; Bloom's `extra` reads the
 * object less its named fields. Encode writes the named fields, then the others, never over a
 * named one.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

interface PersonName {
  readonly first: string | undefined;
  readonly last: string | undefined;
  readonly [key: string]: unknown;
}

const m = require('./packages/format-app/Sources/App/CodableRest.bloom') as {
  decodeName: (text: string) => PersonName;
  encodeName: (name: PersonName) => string;
  extraKeys: (name: PersonName) => readonly string[];
  extraString: (name: PersonName, key: string) => string | undefined;
  makeName: (first: string, nickname: string) => PersonName;
  renamed: (name: PersonName, first: string) => PersonName;
};

it('keeps the keys no field is coded as, on the object itself', () => {
  const name = m.decodeName('{"first":"Ana","last_name":"Ruiz","displayName":"Ana R.","n":1}');
  expect(name).toEqual({ first: 'Ana', last: 'Ruiz', displayName: 'Ana R.', n: 1 });
  expect(m.extraKeys(name)).toEqual(['displayName', 'n']);
  expect(m.extraString(name, 'displayName')).toBe('Ana R.');
  expect(JSON.parse(m.encodeName(name))).toEqual({
    first: 'Ana',
    last_name: 'Ruiz',
    displayName: 'Ana R.',
    n: 1,
  });
  // Named fields first, then the others.
  expect(Object.keys(JSON.parse(m.encodeName(name)))).toEqual([
    'first',
    'last_name',
    'displayName',
    'n',
  ]);
});

it('takes a TS value with other keys as it is, and builds one in Bloom', () => {
  const fromTs: PersonName = { first: 'Li', last: undefined, full: 'Li Wei' };
  expect(m.extraKeys(fromTs)).toEqual(['full']);
  expect(JSON.parse(m.encodeName(fromTs))).toEqual({ first: 'Li', full: 'Li Wei' });
  const made = m.makeName('Jo', 'jj');
  expect(made).toEqual({ first: 'Jo', last: undefined, nickname: 'jj' });
  expect(m.renamed(made, 'Joan')).toEqual({ first: 'Joan', last: undefined, nickname: 'jj' });
});

it('never writes an other key over a named one', () => {
  // `last` is coded as `last_name`: a wire key `last_name` is the field's, absent or not.
  const name = m.decodeName('{"first":"Ana"}');
  expect(JSON.parse(m.encodeName(name))).toEqual({ first: 'Ana' });
  expect(() => m.decodeName('[]')).toThrow();
});

it('keeps a wire key named like the rest field among the other keys', () => {
  // `extra` is no field's coded key (the rest field has none), so it is one of the others.
  const name = m.decodeName('{"first":"Ana","extra":"x"}');
  expect(m.extraKeys(name)).toEqual(['extra']);
  expect(m.extraString(name, 'extra')).toBe('x');
  expect(JSON.parse(m.encodeName(name))).toEqual({ first: 'Ana', extra: 'x' });
});

it('keeps a "__proto__" wire key as a key, never as the prototype', () => {
  const text = '{"first":"Ana","__proto__":{"polluted":true},"n":1}';
  const name = m.decodeName(text);
  expect(m.extraKeys(name)).toEqual(['__proto__', 'n']);
  expect(Object.getPrototypeOf(name)).toBe(Object.prototype);
  expect((name as { polluted?: unknown }).polluted).toBeUndefined();
  const encoded = m.encodeName(name);
  expect(JSON.parse(encoded)).toEqual(JSON.parse(text));
  expect(Object.keys(JSON.parse(encoded))).toEqual(['first', '__proto__', 'n']);
});
