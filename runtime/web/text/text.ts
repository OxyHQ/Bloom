/**
 * Bloom's strings count user-perceived characters (extended grapheme clusters), as Swift's do:
 * `String.count`, `slice`, `firstIndex(of:)`, padding and a regex match's `start` are in
 * characters on every backend. `"👍🏽".count` is 1, where JS's `length` is 4 (`s.utf16.count`).
 *
 * Where the engine has `Intl.Segmenter` (V8, JavaScriptCore) it splits the string; elsewhere
 * (Hermes) UAX #29's rules run over the break classes of `generated/graphemes.generated.ts`
 * (uax29.ts: GB3 to GB13, the Indic conjunct rule GB9c included). On the web they are a chunk
 * loaded only by a browser without `Intl.Segmenter` (grapheme-rules.web.ts), so a page's boot
 * carries no table. A string of code units below U+0300 with no CR LF is one character per
 * unit, read without segmenting.
 */
import { ruleBoundaries } from './grapheme-rules';

// Whether a text is only emoji, and how many (`String.onlyEmojiCount`): jumbo emoji.
export { emojiOnlyCount } from './emoji';

type Segmenter = { segment(s: string): Iterable<{ segment: string; index: number }> };
const IntlWithSegmenter = Intl as unknown as {
  Segmenter?: new (locale?: string, options?: { granularity: string }) => Segmenter;
};
let segmenter: Segmenter | null | undefined;

function intlSegmenter(): Segmenter | null {
  if (segmenter === undefined) {
    segmenter = IntlWithSegmenter.Segmenter
      ? new IntlWithSegmenter.Segmenter(undefined, { granularity: 'grapheme' })
      : null;
  }
  return segmenter;
}

/** Whether `s` is one character per UTF-16 unit but for its CR LFs (nothing at or past U+0300). */
function simple(s: string): boolean {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) >= 0x300) return false;
  return true;
}

/** The last string segmented, and its boundaries: a loop over one string's offsets
 * (`regexMatches`' match starts, `characterOffset` per match) segments it once, not per call. */
let lastSegmented: string | undefined;
let lastBoundaries: readonly number[] = [];

/** The UTF-16 offsets where `s`'s characters start, then `s.length`. */
export function characterBoundaries(s: string): readonly number[] {
  if (s === lastSegmented) return lastBoundaries;
  const out = segmentBoundaries(s);
  lastSegmented = s;
  lastBoundaries = out;
  return out;
}

function segmentBoundaries(s: string): number[] {
  if (simple(s)) {
    const out: number[] = [];
    for (let i = 0; i < s.length; i++) {
      if (!(i > 0 && s.charCodeAt(i) === 0x0a && s.charCodeAt(i - 1) === 0x0d)) out.push(i);
    }
    out.push(s.length);
    return out;
  }
  const intl = intlSegmenter();
  if (!intl) return ruleBoundaries(s);
  const out = Array.from(intl.segment(s), (x) => x.index);
  out.push(s.length);
  return out;
}

/** The user-perceived characters of `s`. */
export function characters(s: string): string[] {
  const at = characterBoundaries(s);
  const out: string[] = [];
  for (let i = 0; i + 1 < at.length; i++) out.push(s.slice(at[i], at[i + 1]));
  return out;
}

/** How many user-perceived characters `s` has (Swift's `String.count`). */
export function characterCount(s: string): number {
  if (simple(s)) {
    let pairs = 0;
    for (let i = s.indexOf('\r\n'); i !== -1; i = s.indexOf('\r\n', i + 2)) pairs++;
    return s.length - pairs;
  }
  return characterBoundaries(s).length - 1;
}

/** Character offset `n` of `s` as a UTF-16 offset (clamped to the ends). */
export function utf16Offset(s: string, n: number): number {
  if (n <= 0) return 0;
  if (simple(s) && !s.includes('\r\n')) return Math.min(n, s.length);
  const at = characterBoundaries(s);
  return at[Math.min(n, at.length - 1)] as number;
}

/** UTF-16 offset `u` of `s` as a character offset: the characters of `s.slice(0, u)`. */
export function characterOffset(s: string, u: number): number {
  if (u <= 0) return 0;
  if (simple(s) && !s.includes('\r\n')) return Math.min(u, s.length);
  const at = characterBoundaries(s);
  // A boundary is the index of the character it starts; inside a character, the prefix ends in
  // a part of it, which counts as one more.
  let lo = 0;
  let hi = at.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((at[mid] as number) <= u) lo = mid;
    else hi = mid - 1;
  }
  return at[lo] === u ? lo : characterCount(s.slice(0, u));
}

/** The characters of `s` from `start` up to `end` (JS's `slice`, in characters: a negative
 * offset counts from the end). */
export function characterSlice(s: string, start: number, end?: number): string {
  if (simple(s) && !s.includes('\r\n')) return s.slice(start, end);
  const at = characterBoundaries(s);
  const count = at.length - 1;
  const clamp = (n: number) => (n < 0 ? Math.max(count + n, 0) : Math.min(n, count));
  const from = clamp(start);
  const to = end === undefined ? count : clamp(end);
  return from >= to ? '' : s.slice(at[from], at[to]);
}

/**
 * Swift's `Hashable`, for a dictionary's key or a set's element that is not a string, an `Int` or
 * a `Bool` (`[Point: Int]`, `Set<Tab>`, `[Double: Int]`). It gives a value's canonical text: two
 * values have the same text exactly when Bloom's `==` finds them equal. A struct compares field
 * by field (an absent optional is `none`), an enum case by its tag and payload, an array in
 * order, a dictionary and a set whatever their order, a `Date` by its instant. A class instance
 * is itself (its identity). As Swift's `Double`, `-0.0` is `0.0`, and `NaN` equals nothing, not
 * even itself: each `NaN` is a key of its own that no lookup finds.
 */
let nanKeys = 0;
let identityCount = 0;
const identities = new WeakMap<object, number>();

export function hashKey(value: unknown): string {
  switch (typeof value) {
    case 'undefined':
      return 'u';
    case 'boolean':
      return value ? 't' : 'f';
    case 'number':
      if (Number.isNaN(value)) return `N${nanKeys++}`;
      return `n${value === 0 ? 0 : value}`;
    case 'string':
      return JSON.stringify(value);
    case 'bigint':
      return `b${value}`;
    case 'object': {
      if (value === null) return 'u';
      if (value instanceof Date) return `d${value.getTime()}`;
      if (Array.isArray(value)) return `[${value.map(hashKey).join(',')}]`;
      if (value instanceof Map) {
        const entries = [...value].map(([k, v]) => `${hashKey(k)}:${hashKey(v)}`).sort();
        return `M{${entries.join(',')}}`;
      }
      if (value instanceof Set) return `S{${[...value].map(hashKey).sort().join(',')}}`;
      const proto = Object.getPrototypeOf(value);
      if (proto === Object.prototype || proto === null) {
        const fields = Object.keys(value)
          .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${hashKey((value as Record<string, unknown>)[k])}`);
        return `{${fields.join(',')}}`;
      }
      return `o${identity(value)}`;
    }
    default:
      return `o${identity(value as object)}`;
  }
}

function identity(value: object): number {
  const known = identities.get(value);
  if (known !== undefined) return known;
  identityCount += 1;
  identities.set(value, identityCount);
  return identityCount;
}

/**
 * Swift's `Dictionary<Key: Hashable, Value>` for a key hashed by {@link hashKey}: a JS `Map` (it
 * is one, for TS and for `instanceof`) whose keys are equal as Bloom's `==` finds them, in the
 * order they were first set. `new KeyedMap(entries)` copies another map's entries.
 */
export class KeyedMap<K, V> extends Map<K, V> {
  private readonly table = new Map<string, [K, V]>();

  constructor(entries?: Iterable<readonly [K, V]> | null) {
    super();
    if (entries) for (const [key, value] of entries) this.set(key, value);
  }

  override get size(): number {
    return this.table.size;
  }

  override get(key: K): V | undefined {
    return this.table.get(hashKey(key))?.[1];
  }

  override has(key: K): boolean {
    return this.table.has(hashKey(key));
  }

  override set(key: K, value: V): this {
    const hash = hashKey(key);
    const entry = this.table.get(hash);
    if (entry) entry[1] = value;
    else this.table.set(hash, [key, value]);
    return this;
  }

  override delete(key: K): boolean {
    return this.table.delete(hashKey(key));
  }

  override clear(): void {
    this.table.clear();
  }

  override forEach(each: (value: V, key: K, map: Map<K, V>) => void, self?: unknown): void {
    for (const [key, value] of this.table.values()) each.call(self, value, key, this);
  }

  override *entries(): MapIterator<[K, V]> {
    for (const [key, value] of this.table.values()) yield [key, value];
  }

  override *keys(): MapIterator<K> {
    for (const [key] of this.table.values()) yield key;
  }

  override *values(): MapIterator<V> {
    for (const [, value] of this.table.values()) yield value;
  }

  override [Symbol.iterator](): MapIterator<[K, V]> {
    return this.entries();
  }
}

/** Swift's `Set<Element: Hashable>` for an element hashed by {@link hashKey}: a JS `Set` (it is
 * one) whose elements are equal as Bloom's `==` finds them, in the order they were inserted. */
export class KeyedSet<T> extends Set<T> {
  private readonly table = new Map<string, T>();

  constructor(values?: Iterable<T> | null) {
    super();
    if (values) for (const value of values) this.add(value);
  }

  override get size(): number {
    return this.table.size;
  }

  override has(value: T): boolean {
    return this.table.has(hashKey(value));
  }

  override add(value: T): this {
    const hash = hashKey(value);
    if (!this.table.has(hash)) this.table.set(hash, value);
    return this;
  }

  override delete(value: T): boolean {
    return this.table.delete(hashKey(value));
  }

  override clear(): void {
    this.table.clear();
  }

  override forEach(each: (value: T, again: T, set: Set<T>) => void, self?: unknown): void {
    for (const value of this.table.values()) each.call(self, value, value, this);
  }

  override *values(): SetIterator<T> {
    yield* this.table.values();
  }

  override keys(): SetIterator<T> {
    return this.values();
  }

  override *entries(): SetIterator<[T, T]> {
    for (const value of this.table.values()) yield [value, value];
  }

  override [Symbol.iterator](): SetIterator<T> {
    return this.values();
  }
}
