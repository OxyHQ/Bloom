/**
 * Codable for an enum with payloads (Swift 5.5's synthesis): `.disc(radius: 1.5)` is
 * `{"disc": {"radius": 1.5}}`, an unlabelled payload `_0`, a case without one `{}`; decoding
 * gives each back, and an unknown case is a decoding error naming the cases.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/CaseCodable.bloom') as {
  figuresRun: () => [unknown[], boolean, string];
};

it('codes an enum with payloads as Swift does', () => {
  const [encoded, same, error] = m.figuresRun();
  expect(encoded).toEqual([
    { disc: { radius: 1.5 } },
    { box: { w: 2, h: 3 } },
    { pair: { _0: 7, _1: 'x' } },
    { blank: {} },
  ]);
  expect(same).toBe(true);
  expect(error).toContain('one of "disc", "box", "pair", "blank"');
});
