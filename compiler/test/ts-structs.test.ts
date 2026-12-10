/**
 * The TS-to-struct interop rule: a TS object fits a Bloom struct by its fields, and is the struct
 * as it is (ts-pass-through.test.ts). A TS field it does not declare never reaches `==` (nor
 * Codable, which reads the declared fields by name), and a write to the struct never reaches the
 * TS object.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

type Fan = { id: string; name?: string; secret: string };

const m = require('./bloom/ts-structs.bloom') as {
  tsStructsRun: (a: Fan, b: Fan) => [boolean, string];
};

it('fits a TS object to a struct by its declared fields', () => {
  const a: Fan = { id: 'u1', name: 'Ada', secret: 'one' };
  const b: Fan = { id: 'u1', name: 'Ada', secret: 'two' };
  const [equal, changed] = m.tsStructsRun(a, b);
  expect(equal).toBe(true);
  expect(changed).toBe('changed');
  expect(a.id).toBe('u1');
});
