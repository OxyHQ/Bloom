/**
 * Whether a text is only emoji, and how many: what draws "😂" or "🇪🇸🔥" large (jumbo emoji, as chat
 * apps do), `String.onlyEmojiCount(max:)` in Bloom. The same rules, over the same table, on every
 * platform: here, Android's `EmojiOnly.kt` and iOS's `EmojiOnly.swift`, each held to one corpus
 * (`compiler/conformance/emoji-only/cases.txt`).
 *
 * The answer is `n` (1…`max`) when the text is `n` emoji and nothing else but whitespace (JS's
 * `\s`) around and between them, and 0 otherwise: any other character (a letter, a digit, `$FAIR`,
 * an `@mention`, a link), an empty text, more than `max` emoji, a text-style emoji (`❤` with no
 * U+FE0F, or any with U+FE0E) or a lone regional indicator. An emoji is one user-perceived
 * character (UAX #29's extended grapheme cluster), built from:
 *
 * - a base: a code point of Unicode's `Emoji` (`generated/emoji.generated.ts`), or `#`, `*` and the
 *   digits (keycap bases);
 * - after it, U+FE0F (drawn as an emoji), U+20E3 on a keycap base (a keycap), a skin tone
 *   (U+1F3FB…1F3FF) on a pictographic base, tags (U+E0020…E007F, a subdivision flag);
 * - U+200D (ZWJ) and another pictographic base after a pictographic base (👨‍👩‍👧, ❤️‍🔥);
 * - two regional indicators (a flag, 🇪🇸).
 *
 * It is drawn as an emoji (and counts) when its base is one by default (`Emoji_Presentation`), or
 * it carries U+FE0F on a pictographic base, a keycap, a skin tone or a ZWJ join, or it is a flag.
 * A text longer than 24 UTF-16 units per emoji allowed is answered 0 without being read, so a
 * post's body costs nothing.
 */
import { EMOJI_RANGES } from './generated/emoji.generated';

/** UTF-16 units allowed per emoji before a text is not read at all (the longest emoji is 15). */
const UNITS_PER_EMOJI = 24;

const ZWJ = 0x200d;
const VS15 = 0xfe0e;
const VS16 = 0xfe0f;
const KEYCAP = 0x20e3;

/** The table's ranges as absolute starts, ends (exclusive) and kinds, read once. */
let starts: Int32Array | undefined;
let ends: Int32Array;
let kinds: Uint8Array;

function decode(): void {
  const n = EMOJI_RANGES.length / 2;
  starts = new Int32Array(n);
  ends = new Int32Array(n);
  kinds = new Uint8Array(n);
  let at = 0;
  for (let i = 0; i < n; i++) {
    const length = EMOJI_RANGES[i * 2 + 1] as number;
    at += EMOJI_RANGES[i * 2] as number;
    starts[i] = at;
    at += Math.abs(length);
    ends[i] = at;
    kinds[i] = length > 0 ? 2 : 1;
  }
}

/** 0: no emoji, 1: an emoji that is text by default, 2: one that is an emoji by default. */
function kindOf(cp: number): number {
  if (cp < 0x80) return cp === 0x23 || cp === 0x2a || (cp >= 0x30 && cp <= 0x39) ? 1 : 0;
  if (starts === undefined) decode();
  const s = starts as Int32Array;
  let lo = 0;
  let hi = s.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < (s[mid] as number)) hi = mid - 1;
    else if (cp >= (ends[mid] as number)) lo = mid + 1;
    else return kinds[mid] as number;
  }
  return 0;
}

/** JS's `\s`: the whitespace and line terminators ECMAScript names. */
function isSpace(cp: number): boolean {
  switch (cp) {
    case 0x09:
    case 0x0a:
    case 0x0b:
    case 0x0c:
    case 0x0d:
    case 0x20:
    case 0xa0:
    case 0x1680:
    case 0x2028:
    case 0x2029:
    case 0x202f:
    case 0x205f:
    case 0x3000:
    case 0xfeff:
      return true;
    default:
      return cp >= 0x2000 && cp <= 0x200a;
  }
}

/** How many emoji `s` is when it is nothing else (whitespace aside), at most `max`; 0 otherwise. */
export function emojiOnlyCount(s: string, max: number): number {
  if (max <= 0 || s.length === 0 || s.length > max * UNITS_PER_EMOJI) return 0;
  let count = 0;
  // The emoji being read: whether there is one, whether it is drawn as an emoji, and its base: a
  // pictographic one (a ZWJ may join another to it), a keycap base, or one regional indicator
  // awaiting its pair.
  let open = false;
  let shown = false;
  let pictographic = false;
  let keycap = false;
  let indicator = false;
  // The last code point was a ZWJ after a pictographic base.
  let joining = false;
  for (let i = 0; i < s.length; ) {
    const cp = s.codePointAt(i) as number;
    i += cp > 0xffff ? 2 : 1;
    if (isSpace(cp)) {
      if (open && !shown) return 0;
      open = false;
      joining = false;
      continue;
    }
    if (cp === VS15) return 0;
    const tone = cp >= 0x1f3fb && cp <= 0x1f3ff;
    const regional = cp >= 0x1f1e6 && cp <= 0x1f1ff;
    if (
      cp === ZWJ ||
      cp === VS16 ||
      cp === KEYCAP ||
      (cp >= 0xe0020 && cp <= 0xe007f) ||
      (tone && open)
    ) {
      // What extends the emoji being read: never a text of its own, a keycap only on a keycap base,
      // a skin tone only on a pictographic one.
      if (!open || (cp === KEYCAP && !keycap) || (tone && !pictographic)) return 0;
      if (cp === KEYCAP || tone || (cp === VS16 && pictographic)) shown = true;
      joining = cp === ZWJ && pictographic;
      continue;
    }
    if (regional && open && indicator) {
      // The second of a pair: a flag.
      indicator = false;
      shown = true;
      continue;
    }
    const kind = kindOf(cp);
    if (kind === 0) return 0;
    const base = cp < 0x80;
    if (joining && !regional && !base) {
      // A ZWJ between two pictographic bases: one emoji (UAX #29's GB11).
      joining = false;
      shown = true;
      continue;
    }
    if (open && !shown) return 0;
    count++;
    if (count > max) return 0;
    open = true;
    shown = kind === 2 && !regional;
    pictographic = !regional && !base && !tone;
    keycap = base;
    indicator = regional;
    joining = false;
  }
  return open && !shown ? 0 : count;
}
