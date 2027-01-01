import { FLAG_PACK_DIGITS, unpackFlagText } from '../phone-input/flag-pack';
import { COUNTRY_FLAGS, countryFlagArt } from '../phone-input/flags';
import { countryFlagArt as nativeCountryFlagArt } from '../phone-input/flags.native';

/**
 * Native bundles carry the flag table packed (`flags.native.ts`, from `flags.ts` by
 * `scripts/country-flags/pack-flags.mjs`); the web carries it plain. Both must draw the same
 * flags: every flag the native table unpacks to is the plain one, shape for shape.
 */
describe('the packed native flag table', () => {
  it('unpacks to exactly the plain table, every flag', () => {
    const ids = Object.keys(COUNTRY_FLAGS);
    expect(ids.length).toBeGreaterThan(250);
    for (const id of ids) {
      expect(nativeCountryFlagArt(id)).toStrictEqual(COUNTRY_FLAGS[id]);
      expect(countryFlagArt(id)).toBe(COUNTRY_FLAGS[id]);
    }
    expect(nativeCountryFlagArt('XX')).toBeUndefined();
    expect(countryFlagArt('XX')).toBeUndefined();
  });

  it('is decoded once', () => {
    const parse = jest.spyOn(JSON, 'parse');
    nativeCountryFlagArt('FR');
    nativeCountryFlagArt('JP');
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
  });
});

describe('unpackFlagText', () => {
  const digit = (n: number) => FLAG_PACK_DIGITS[n]!;

  it('copies literal text, references and overlapping runs', () => {
    // "abcd" then a reference of length 4 + 2 at distance 4: "abcdab".
    expect(unpackFlagText(`abcd~${digit(2)}${digit(4)}`)).toBe('abcdabcdab');
    // A run longer than its distance repeats it: "x" then 9 more at distance 1.
    expect(unpackFlagText(`x~${digit(5)}${digit(1)}!`)).toBe(`${'x'.repeat(10)}!`);
    // A two-digit distance: (45 - 45) + 2 * 45 = 90 back.
    const text = 'M0 0h513v342H0z'.repeat(6);
    const distance = `${digit(45)}${digit(2)}`;
    expect(unpackFlagText(`${text}~${digit(0)}${distance}`)).toBe(text + text.slice(0, 4));
  });

  it('refuses a reference before the start or a digit outside the alphabet', () => {
    expect(() => unpackFlagText(`ab~${digit(0)}${digit(5)}`)).toThrow('corrupt');
    expect(() => unpackFlagText('ab~"')).toThrow('corrupt');
    expect(() => unpackFlagText('ab~')).toThrow('corrupt');
  });
});
