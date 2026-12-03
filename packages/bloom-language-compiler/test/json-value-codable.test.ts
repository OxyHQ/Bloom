/**
 * `JSONValue`'s codec is a pass-through: a `[String: JSONValue]` field keeps the free-form object
 * the wire holds (nested, of any kinds), a `JSONValue` field any value, and encoding writes them
 * back unchanged; an absent optional is left out.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/JSONValues.bloom') as {
  moduleRefRoundTrip: (text: string) => string;
  jsonValueRoundTrip: (text: string) => string;
};

it('decodes and encodes free-form JSON as it is', () => {
  const ref = {
    id: 'm1',
    params: { limit: 20, nested: { on: true, tags: ['a', null] } },
    raw: [1, 'two', { three: 3 }],
    items: [null, false, 0, 'x'],
  };
  expect(JSON.parse(m.moduleRefRoundTrip(JSON.stringify(ref)))).toEqual(ref);
  const bare = { id: 'm2', raw: 'text', items: [] };
  expect(JSON.parse(m.moduleRefRoundTrip(JSON.stringify(bare)))).toEqual(bare);
  expect(m.jsonValueRoundTrip('{"a":[1,{"b":null}]}')).toBe('{"a":[1,{"b":null}]}');
});
