/**
 * UAX #29's extended grapheme cluster rules (GB3 to GB13, the Indic conjunct rule GB9c included)
 * over the break classes of `generated/graphemes.generated.ts`: Bloom's characters on an engine
 * without `Intl.Segmenter` (Hermes; text.ts). What `characterCount` and the rest read there.
 */
import { CONJUNCT_BREAKS, GRAPHEME_BREAKS } from './generated/graphemes.generated';

// Break classes (scripts/generate-graphemes.mjs).
const CR = 1;
const LF = 2;
const CONTROL = 3;
const EXTEND = 4;
const ZWJ = 5;
const RI = 6;
const PREPEND = 7;
const SPACING_MARK = 8;
const L = 9;
const V = 10;
const T = 11;
const LV = 12;
const LVT = 13;
const PICTOGRAPHIC = 14;

// Indic_Conjunct_Break values (GB9c).
const CONSONANT = 1;
const LINKER = 2;
const CONJUNCT_EXTEND = 3;

/** The break class of `cp` (0: Other), by binary search over the table's ranges. */
function classOf(cp: number): number {
  if (cp < 0x20) return cp === 0x0d ? CR : cp === 0x0a ? LF : CONTROL;
  if (cp < 0x7f) return 0;
  return lookup(GRAPHEME_BREAKS, cp);
}

/** `cp`'s Indic_Conjunct_Break (0: None). */
function conjunctOf(cp: number): number {
  return cp < 0x300 ? 0 : lookup(CONJUNCT_BREAKS, cp);
}

/** `cp`'s value in a table of `start, length, value` triples (0 where none lists it). */
function lookup(table: readonly number[], cp: number): number {
  let lo = 0;
  let hi = table.length / 3 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const start = table[mid * 3] as number;
    if (cp < start) hi = mid - 1;
    else if (cp >= start + (table[mid * 3 + 1] as number)) lo = mid + 1;
    else return table[mid * 3 + 2] as number;
  }
  return 0;
}

/** The UTF-16 offsets where `s`'s characters start, then `s.length` (UAX #29, GB3 to GB13). */
export function uax29Boundaries(s: string): number[] {
  const out: number[] = [];
  let previous = -1;
  // GB11: an Extended_Pictographic, then Extend*, then the ZWJ just read.
  let pictographic = false;
  let zwjAfterPictographic = false;
  // GB12/13: how many Regional_Indicators run up to here.
  let indicators = 0;
  // GB9c: 1 after a Consonant (then Extends or Linkers), 2 once a Linker followed it.
  let conjunct = 0;
  for (let i = 0; i < s.length; ) {
    const cp = s.codePointAt(i) as number;
    const c = classOf(cp);
    const incb = conjunctOf(cp);
    let joins = false;
    if (previous !== -1) {
      const p = previous;
      if (p === CR && c === LF) joins = true;
      else if (p === CR || p === LF || p === CONTROL || c === CR || c === LF || c === CONTROL)
        joins = false;
      else if (p === L && (c === L || c === V || c === LV || c === LVT)) joins = true;
      else if ((p === LV || p === V) && (c === V || c === T)) joins = true;
      else if ((p === LVT || p === T) && c === T) joins = true;
      else if (c === EXTEND || c === ZWJ || c === SPACING_MARK || p === PREPEND) joins = true;
      else if (incb === CONSONANT && conjunct === 2) joins = true;
      else if (c === PICTOGRAPHIC && zwjAfterPictographic) joins = true;
      else if (p === RI && c === RI) joins = indicators % 2 === 1;
    }
    if (!joins) out.push(i);
    zwjAfterPictographic = c === ZWJ && pictographic;
    if (c === PICTOGRAPHIC) pictographic = true;
    else if (c !== EXTEND && c !== ZWJ) pictographic = false;
    indicators = c === RI ? indicators + 1 : 0;
    if (incb === CONSONANT) conjunct = 1;
    else if (incb === LINKER && conjunct > 0) conjunct = 2;
    else if (incb !== CONJUNCT_EXTEND) conjunct = 0;
    previous = c;
    i += cp > 0xffff ? 2 : 1;
  }
  out.push(s.length);
  return out;
}
