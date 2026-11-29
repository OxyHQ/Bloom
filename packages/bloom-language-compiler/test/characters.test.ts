/**
 * Swift's `Character`: `for ch in s` walks grapheme clusters (an emoji with its skin tone is one),
 * `isUppercase`/`isLetter` read the character, and `String(x)` is the value as text.
 */

// A module, so its names are its own (tsc checks the tests together).
export {};

const m = require('./packages/format-app/Sources/App/Characters.bloom') as {
  characterRun: (text: string) => [string[], number, number, string, string, string];
};

it('walks a string by its characters', () => {
  const [chars, upper, letters, first, last, described] = m.characterRun('Hé👍🏽!');
  expect(chars).toEqual(['H', 'é', '👍🏽', '!']);
  expect(upper).toBe(1);
  expect(letters).toBe(2);
  expect(first).toBe('H');
  expect(last).toBe('!');
  expect(described).toBe('42true');
});
