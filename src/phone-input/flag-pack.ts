/**
 * The decoder for `flags.native.ts`, a text LZ77 (`scripts/country-flags/pack-flags.mjs` writes it).
 *
 * Metro inlines every module on native, so every app that links `phone-input` carries the whole
 * flag table in its Hermes bundle: 145 KB of SVG path text, much of it repeated (the same stripes,
 * stars and crosses in many flags). Packed, it is half of that. The packed text stays printable
 * ASCII, so Hermes stores it one byte a character: a literal run is the text itself, and a
 * back-reference is `~`, then its `length - MIN_MATCH` and `distance`, each a varint in the 91
 * printable characters that are not `"`, `\` or `~` (a digit below 45 ends the number, one from 45
 * carries on, least significant first). The web keeps the plain `flags.ts`: HTTP compression already
 * gets more out of the plain text than out of the packed one.
 */

/** The back-reference marker; the packer refuses text that contains it. */
export const FLAG_PACK_MARKER = '~';
/** The shortest run the packer refers back to. */
export const FLAG_PACK_MIN_MATCH = 4;
/** Varint digits: printable ASCII but `"`, `\` and the marker. */
export const FLAG_PACK_DIGITS = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i))
  .filter((char) => char !== '"' && char !== '\\' && char !== FLAG_PACK_MARKER)
  .join('');
const HALF = 45;

/** A character code's digit value, or -1. */
const DIGIT_VALUE = new Int8Array(128).fill(-1);
for (let i = 0; i < FLAG_PACK_DIGITS.length; i++) DIGIT_VALUE[FLAG_PACK_DIGITS.charCodeAt(i)] = i;

/** The text `pack-flags.mjs` packed into `packed`. */
export function unpackFlagText(packed: string): string {
  let text = '';
  let at = 0;
  const read = () => {
    let value = 0;
    for (let scale = 1; ; scale *= HALF) {
      const digit = DIGIT_VALUE[packed.charCodeAt(at++)] ?? -1;
      if (digit < 0) throw new Error('Flag table: corrupt');
      if (digit < HALF) return value + digit * scale;
      value += (digit - HALF) * scale;
    }
  };
  while (at < packed.length) {
    const marker = packed.indexOf(FLAG_PACK_MARKER, at);
    if (marker < 0) {
      text += packed.slice(at);
      break;
    }
    text += packed.slice(at, marker);
    at = marker + 1;
    const length = read() + FLAG_PACK_MIN_MATCH;
    const distance = read();
    const from = text.length - distance;
    if (distance <= 0 || from < 0) throw new Error('Flag table: corrupt');
    // A run longer than its distance repeats what it is copying, character by character.
    if (length <= distance) text += text.slice(from, from + length);
    else for (let i = 0; i < length; i++) text += text[from + i];
  }
  return text;
}
