/**
 * The TS-to-struct interop rule: a TS object fits a Bloom struct by its fields, and the struct is
 * a copy of its declared fields alone. A TS field it does not declare never reaches `==` (nor
 * Codable or `description`, which read the same copy: the golden emit/ts_struct_fit), and a write to the struct never reaches the TS object.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Fan = { id: string; name?: string; secret: string };

const m = require('./bloom/ts-structs.bloom') as {
  tsStructsRun: (a: Fan, b: Fan) => [boolean, string];
};

it('fits a TS object to a struct by its declared fields, a copy', () => {
  const a: Fan = { id: 'u1', name: 'Ada', secret: 'one' };
  const b: Fan = { id: 'u1', name: 'Ada', secret: 'two' };
  const [equal, changed] = m.tsStructsRun(a, b);
  expect(equal).toBe(true);
  expect(changed).toBe('changed');
  expect(a.id).toBe('u1');
});
