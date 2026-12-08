/**
 * `s.utf16.codeUnits`: a string's UTF-16 code units as numbers, JS's `charCodeAt(i)` for each `i`
 * (a surrogate pair is two units), so a hash TS computed from them reads the same.
 */

export {};

const m = require('./packages/format-app/Sources/App/CodeUnits.bloom') as {
  hashHue: (name: string) => number;
  units: (s: string) => number[];
};

function tsHashHue(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}

it('gives each UTF-16 unit as JS does', () => {
  expect(m.units('abc')).toEqual([97, 98, 99]);
  expect(m.units('👍')).toEqual([0xd83d, 0xdc4d]);
  expect(m.units('')).toEqual([]);
});

it('hashes a name as TS does', () => {
  for (const name of ['The Daily', 'Café', 'Pódcast 👍🏽'])
    expect(m.hashHue(name)).toBe(tsHashHue(name));
});
