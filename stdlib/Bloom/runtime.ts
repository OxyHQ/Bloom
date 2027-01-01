// The standard library's JS primitives (ADR 0002, section 3). Only the standard
// library's `.bloom` files see these, through their `extern module "./runtime"`;
// app code never does. Each export is small and typed: the Bloom declaration of
// each one states its type, and tsc checks the crossing.
//
// Pure and platform-agnostic: this file imports no React, React Native or Expo module, so a
// library that draws no view runs on plain Node (a server). What reaches those lives beside it:
// `locale-hook.ts` (a view's read of the preferred locale) and `stores.ts` (the stores' native
// modules), each imported only by the standard library file that needs it.

// The language's string helpers, written beside this file (`text.ts`, the same source): not the
// language's index, which loads the whole UI runtime.
import { characterCount, characterOffset, characters as segment, utf16Offset } from './text';

// Whether a text is only emoji, and how many (Core.bloom's `onlyEmojiCount`): the language's text
// helpers' own, the same rules and table Android and iOS read.
export { emojiOnlyCount } from './text';
// Who hears the preferred locale change: the DOM runtime's signal on the web (`locale-signal.web.ts`), no one on Node.
import { localeChanged, provideCatalogLookup, trackLocale } from './locale-signal';

// ---- strings ----------------------------------------------------------------
//
// Bloom's strings count user-perceived characters, as Swift's do: offsets and lengths here are
// in characters (`@oxy.so/bloom-language`'s `characterCount`), and the `utf16` view's are JS's.

/** The user-perceived characters of `s` (extended grapheme clusters). */
export function characters(s: string): readonly string[] {
  return segment(s);
}

/** The character offset of the first `sub` at or after character `from`, or -1. */
export function indexOf(s: string, sub: string, from: number): number {
  const at = s.indexOf(sub, utf16Offset(s, from));
  return at < 0 ? -1 : characterOffset(s, at);
}

/** The character offset of the last `sub`, or -1. */
export function lastIndexOf(s: string, sub: string): number {
  const at = s.lastIndexOf(sub);
  return at < 0 ? -1 : characterOffset(s, at);
}

export function replaceAll(s: string, target: string, replacement: string): string {
  return s.split(target).join(replacement);
}

/** The characters of `pad`, repeated, that bring `s` to `length` characters. */
function padding(s: string, length: number, pad: string): string {
  const missing = length - characterCount(s);
  if (missing <= 0 || pad === '') return '';
  const unit = segment(pad);
  let out = '';
  for (let i = 0; i < missing; i++) out += unit[i % unit.length];
  return out;
}

export function padStart(s: string, length: number, pad: string): string {
  return padding(s, length, pad) + s;
}

export function padEnd(s: string, length: number, pad: string): string {
  return s + padding(s, length, pad);
}

// The `utf16` view: JS's own offsets and lengths, for what counts UTF-16 units (a server's
// length limit).

export function utf16Length(s: string): number {
  return s.length;
}

export function utf16Units(s: string): number[] {
  const units: number[] = new Array(s.length);
  for (let i = 0; i < s.length; i++) units[i] = s.charCodeAt(i);
  return units;
}

export function utf16Slice(s: string, start: number, end: number): string {
  return s.slice(start, end);
}

export function utf16IndexOf(s: string, sub: string, from: number): number {
  return s.indexOf(sub, from);
}

export function utf16LastIndexOf(s: string, sub: string): number {
  return s.lastIndexOf(sub);
}

export function utf16PadStart(s: string, length: number, pad: string): string {
  return s.padStart(length, pad);
}

export function utf16PadEnd(s: string, length: number, pad: string): string {
  return s.padEnd(length, pad);
}

export function repeatString(s: string, count: number): string {
  return count > 0 ? s.repeat(count) : '';
}

export function compareStrings(a: string, b: string, locale: string): number {
  return a.localeCompare(b, locale || preferredLocale());
}

/** `localizedStandardContains`'s text: its accents taken off (decomposed, the combining marks dropped) and lower-cased in the page's language. */
export function foldedForSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLocaleLowerCase();
}

export function trimStart(s: string): string {
  return s.trimStart();
}

export function trimEnd(s: string): string {
  return s.trimEnd();
}

/**
 * One `Intl` formatter per kind, locale and options, made once and kept: a feed formats a count and a time on every row, and
 * making an `Intl.NumberFormat` or `DateTimeFormat` costs far more than formatting with one.
 */
const formatters = new Map<
  string,
  Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat
>();

function cachedFormatter<
  F extends Intl.NumberFormat | Intl.DateTimeFormat | Intl.RelativeTimeFormat,
>(kind: string, locale: string, options: object, make: () => F): F {
  const key = `${kind}|${locale}|${JSON.stringify(options)}`;
  let format = formatters.get(key) as F | undefined;
  if (!format) {
    format = make();
    formatters.set(key, format);
  }
  return format;
}

function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  return cachedFormatter('n', locale, options, () => new Intl.NumberFormat(locale, options));
}

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  return cachedFormatter('d', locale, options, () => new Intl.DateTimeFormat(locale, options));
}

function relativeFormat(
  locale: string,
  options: Intl.RelativeTimeFormatOptions,
): Intl.RelativeTimeFormat {
  return cachedFormatter('r', locale, options, () => new Intl.RelativeTimeFormat(locale, options));
}

export function formatNumber(
  n: number,
  locale: string,
  minFraction: number,
  maxFraction: number,
  percent: boolean,
): string {
  return numberFormat(locale || preferredLocale(), {
    style: percent ? 'percent' : 'decimal',
    minimumFractionDigits: minFraction,
    maximumFractionDigits: maxFraction,
  }).format(n);
}

/**
 * `n` in `currency`; a negative fraction bound is the currency's own. With a `symbol` (a currency ISO 4217 has not, Math.bloom's
 * `ownCurrencies`), `n` is written as the locale writes a currency, with `symbol` in the currency's place.
 */
export function formatCurrency(
  n: number,
  locale: string,
  currency: string,
  symbol: string,
  minFraction: number,
  maxFraction: number,
): string {
  const options: Intl.NumberFormatOptions = { style: 'currency', currency };
  if (minFraction >= 0) options.minimumFractionDigits = minFraction;
  if (maxFraction >= 0) options.maximumFractionDigits = maxFraction;
  if (symbol) return ownCurrencyFormat(n, locale || preferredLocale(), symbol, options);
  return numberFormat(locale || preferredLocale(), options).format(n);
}

/** `n` compact in `currency` (`€1.2K`, `1,2 mil €`), at most one decimal; with a `symbol`, that symbol in the currency's place. */
export function formatCompactCurrency(
  n: number,
  locale: string,
  currency: string,
  symbol: string,
): string {
  const options: Intl.NumberFormatOptions = {
    style: 'currency',
    currency,
    notation: 'compact',
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  };
  if (symbol) return ownCurrencyFormat(n, locale || preferredLocale(), symbol, options);
  return numberFormat(locale || preferredLocale(), options).format(n);
}

/**
 * Intl takes no symbol of a currency's own (ICU's formats do: Android's and Apple's runtimes give it theirs). So `n` is written in a
 * currency whose narrow symbol in `locale` is one symbol character, as an own currency's is (⊜): CLDR places that symbol where it places
 * every currency's and spaces it as every symbol (`XXX 12.50` has a space only because its symbol ends in a letter), and `symbol` is put
 * in its place.
 */
function ownCurrencyFormat(
  n: number,
  locale: string,
  symbol: string,
  options: Intl.NumberFormatOptions,
): string {
  const format = numberFormat(locale, {
    ...options,
    currency: symbolCurrency(locale),
    currencyDisplay: 'narrowSymbol',
  });
  return format
    .formatToParts(n)
    .map((part) => (part.type === 'currency' ? symbol : part.value))
    .join('');
}

/** Each locale's currency whose narrow symbol is one symbol character: the euro's, else the dollar's (Swiss German writes "EUR"). */
const symbolCurrencies = new Map<string, string>();

function symbolCurrency(locale: string): string {
  let found = symbolCurrencies.get(locale);
  if (!found) {
    found =
      ['EUR', 'USD'].find((currency) =>
        numberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
          .formatToParts(1)
          .some((part) => part.type === 'currency' && /^\p{S}$/u.test(part.value)),
      ) ?? 'EUR';
    symbolCurrencies.set(locale, found);
  }
  return found;
}

export function formatCompact(n: number, locale: string): string {
  return numberFormat(locale || preferredLocale(), {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(n);
}

export function stringOfNumber(n: number): string {
  return String(n);
}

// ---- collections --------------------------------------------------------------

export function sortedBy<T>(xs: readonly T[], before: (a: T, b: T) => boolean): readonly T[] {
  return [...xs].sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));
}

export function uniqueStrings(xs: readonly string[]): readonly string[] {
  return [...new Set(xs)];
}

/** Whether `s` is one character of `kind` (Swift's `Character.isLetter`, …): a grapheme cluster
 * whose first scalar has the property, its marks after it. */
export function isOne(s: string, kind: string): boolean {
  const pattern: Record<string, RegExp> = {
    letter: /^\p{L}\p{M}*$/u,
    number: /^\p{N}\p{M}*$/u,
    whitespace: /^\s$/u,
    uppercase: /^\p{Lu}\p{M}*$/u,
    lowercase: /^\p{Ll}\p{M}*$/u,
    punctuation: /^\p{P}$/u,
  };
  return pattern[kind]?.test(s) ?? false;
}

export function arrayOfRange(from: number, to: number, step: number): readonly number[] {
  const out: number[] = [];
  if (step > 0) for (let i = from; i < to; i += step) out.push(i);
  else if (step < 0) for (let i = from; i > to; i += step) out.push(i);
  return out;
}

export function setOf<T>(xs: readonly T[]): ReadonlySet<T> {
  return new Set(xs);
}

export function setValues<T>(s: ReadonlySet<T>): readonly T[] {
  return [...s];
}

export function union<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): ReadonlySet<T> {
  return new Set([...a, ...b]);
}

export function intersection<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): ReadonlySet<T> {
  return new Set([...a].filter((x) => b.has(x)));
}

export function subtracting<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): ReadonlySet<T> {
  return new Set([...a].filter((x) => !b.has(x)));
}

// ---- math ---------------------------------------------------------------------

export const PI = Math.PI;
export const E = Math.E;
export const INFINITY = Number.POSITIVE_INFINITY;
export const NAN = Number.NaN;
export const sqrt = Math.sqrt;
export const cbrt = Math.cbrt;
export const pow = Math.pow;
export const exp = Math.exp;
export const log = Math.log;
export const log2 = Math.log2;
export const log10 = Math.log10;
export const sin = Math.sin;
export const cos = Math.cos;
export const tan = Math.tan;
export const asin = Math.asin;
export const acos = Math.acos;
export const atan = Math.atan;
export const atan2 = Math.atan2;
export const hypot = (a: number, b: number): number => Math.hypot(a, b);
export const sinh = Math.sinh;
export const cosh = Math.cosh;
export const tanh = Math.tanh;
export const asinh = Math.asinh;
export const acosh = Math.acosh;
export const atanh = Math.atanh;
export const exp2 = (x: number): number => 2 ** x;
export const expm1 = Math.expm1;
export const log1p = Math.log1p;
export const trunc = Math.trunc;
/** C's `fmod`: JS's `%` on numbers is exactly it (the result has `x`'s sign). */
export const fmod = (x: number, y: number): number => x % y;
export const random = Math.random;
export const isFiniteNumber = (n: number): boolean => Number.isFinite(n);
export const isNaNNumber = (n: number): boolean => Number.isNaN(n);
export const truncate = Math.trunc;

/** A uniformly distributed integer in `from..<to`. */
export function randomInt(from: number, to: number): number {
  return from + Math.floor(Math.random() * (to - from));
}

// ---- time ---------------------------------------------------------------------

/** The standard library's `Date` is a JS `Date`. */
export function dateNow(): Date {
  return new Date();
}

export function dateOfMs(ms: number): Date {
  return new Date(ms);
}

export function msOfDate(date: Date): number {
  return date.getTime();
}

export function nowMs(): number {
  return Date.now();
}

/** A monotonic clock, in milliseconds. */
export function monotonicMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** Milliseconds since 1970 for an ISO 8601 string; `undefined` when it is not one. */
export function parseISO(s: string): number | undefined {
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? undefined : ms;
}

export function isoString(ms: number): string {
  return new Date(ms).toISOString();
}

export function formatDate(
  ms: number,
  locale: string,
  date: string,
  time: string,
  timeZone: string,
): string {
  const options: Intl.DateTimeFormatOptions = {};
  if (date === 'numeric') {
    // Swift's `.numeric` is the numeric date with the full year ("11/26/2026"), not Intl's
    // `short` ("11/26/26"); Intl takes no style beside fields, so the time is its fields too.
    options.year = 'numeric';
    options.month = 'numeric';
    options.day = 'numeric';
    if (time !== 'omitted') {
      options.hour = 'numeric';
      options.minute = '2-digit';
      if (time !== 'short') options.second = '2-digit';
      if (time === 'long') options.timeZoneName = 'short';
    }
  } else {
    if (date !== 'omitted') options.dateStyle = date as Intl.DateTimeFormatOptions['dateStyle'];
    if (time !== 'omitted') options.timeStyle = time as Intl.DateTimeFormatOptions['timeStyle'];
  }
  if (timeZone) options.timeZone = timeZone;
  return dateFormat(locale || preferredLocale(), options).format(ms);
}

/**
 * `ms` with the fields `options` names (Intl's own options: `{ month: 'short', day: 'numeric' }`).
 * An hour is in the locale's clock, as Swift's is. Three keys are the standard library's: `locale`
 * (a style's `.locale(_:)`, over `locale`), `hourCycle` (its clock: Intl's `h11`, `h12`, `h23` or
 * `h24`), and `amPM: 'omitted'`, which drops the day period from the text (Swift's `amPM: .omitted`).
 */
export function formatDateFields(
  ms: number,
  locale: string,
  options: Readonly<Record<string, string>>,
  timeZone: string,
): string {
  const { amPM, hourCycle, locale: styleLocale, ...fields } = options;
  const all: Intl.DateTimeFormatOptions = { ...fields };
  if (hourCycle) all.hourCycle = hourCycle as Intl.DateTimeFormatOptions['hourCycle'];
  if (timeZone) all.timeZone = timeZone;
  const format = dateFormat(styleLocale || locale || preferredLocale(), all);
  if (amPM !== 'omitted') return format.format(ms);
  // The parts without the day period, and the space that set it apart.
  const parts = format.formatToParts(ms);
  const kept = parts.filter((part, i) => {
    if (part.type === 'dayPeriod') return false;
    if (part.type !== 'literal' || part.value.trim() !== '') return true;
    return parts[i + 1]?.type !== 'dayPeriod' && parts[i - 1]?.type !== 'dayPeriod';
  });
  return kept
    .map((part) => part.value)
    .join('')
    .trim();
}

export function formatRelative(value: number, unit: string, locale: string, style: string): string {
  return relativeFormat(locale || preferredLocale(), {
    numeric: 'auto',
    style: style as Intl.RelativeTimeFormatStyle,
  }).format(value, unit as Intl.RelativeTimeFormatUnit);
}

/** `formatRelative` always with the number (`numeric: "always"`): "1 day ago", never "yesterday". */
export function formatRelativeNumeric(
  value: number,
  unit: string,
  locale: string,
  style: string,
): string {
  return relativeFormat(locale || preferredLocale(), {
    numeric: 'always',
    style: style as Intl.RelativeTimeFormatStyle,
  }).format(value, unit as Intl.RelativeTimeFormatUnit);
}

/** The calendar fields of `ms` in the device's time zone (UTC with `utc`). */
export function dateParts(
  ms: number,
  utc: boolean,
): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly weekday: number;
} {
  const d = new Date(ms);
  return utc
    ? {
        year: d.getUTCFullYear(),
        month: d.getUTCMonth() + 1,
        day: d.getUTCDate(),
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
        second: d.getUTCSeconds(),
        weekday: d.getUTCDay() + 1,
      }
    : {
        year: d.getFullYear(),
        month: d.getMonth() + 1,
        day: d.getDate(),
        hour: d.getHours(),
        minute: d.getMinutes(),
        second: d.getSeconds(),
        weekday: d.getDay() + 1,
      };
}

/** Compare calendar fields on the original dates, including years before 100. */
export function sameCalendarDay(a: Date, b: Date, utc: boolean): boolean {
  if (utc) {
    return (
      a.getUTCFullYear() === b.getUTCFullYear() &&
      a.getUTCMonth() === b.getUTCMonth() &&
      a.getUTCDate() === b.getUTCDate()
    );
  }
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function dateFromParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  utc: boolean,
): number {
  return utc
    ? Date.UTC(year, month - 1, day, hour, minute, second)
    : new Date(year, month - 1, day, hour, minute, second).getTime();
}

// The device's locale and time zone, read once and again only when the browser says its languages changed: making an
// `Intl.DateTimeFormat` to ask is a fraction of a millisecond on a phone, and every date a feed row formats asked (45 ms of
// a Mention page's first load on the Pixel). A time zone changed under an open page is read again with the next language change
// or the next time the page comes back to the front.
let deviceOptions: Intl.ResolvedDateTimeFormatOptions | undefined;
let listening = false;
function resolvedDeviceOptions(): Intl.ResolvedDateTimeFormatOptions {
  if (!listening) {
    listening = true;
    const forget = () => {
      deviceOptions = undefined;
    };
    globalThis.addEventListener?.('languagechange', forget);
    globalThis.document?.addEventListener?.('visibilitychange', forget);
  }
  deviceOptions ??= Intl.DateTimeFormat().resolvedOptions();
  return deviceOptions;
}

export function currentLocale(): string {
  return resolvedDeviceOptions().locale;
}

export function currentTimeZone(): string {
  return resolvedDeviceOptions().timeZone;
}

// ---- URL ----------------------------------------------------------------------

export type URLParts = {
  readonly href: string;
  readonly scheme: string;
  readonly host: string;
  readonly port: string;
  readonly path: string;
  readonly query: string;
  readonly fragment: string;
};

function parts(u: URL): URLParts {
  return {
    href: u.href,
    scheme: u.protocol.replace(/:$/, ''),
    host: u.hostname,
    port: u.port,
    path: u.pathname,
    query: u.search.replace(/^\?/, ''),
    fragment: u.hash.replace(/^#/, ''),
  };
}

/** `s` as an absolute URL (resolved against `base` when given); `undefined` when it is not one. */
export function parseURL(s: string, base: string): URLParts | undefined {
  try {
    return parts(base ? new URL(s, base) : new URL(s));
  } catch {
    return undefined;
  }
}

export function encodeComponent(s: string): string {
  return encodeURIComponent(s);
}

export function decodeComponent(s: string): string {
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    return s;
  }
}

// ---- JSON ---------------------------------------------------------------------

/** A JSON value as `JSON.parse` returns it: decoded by the derived `Codable` functions. */
export type JSONValue = unknown;

export function parseJSON(text: string): JSONValue {
  return JSON.parse(text) as JSONValue;
}

export function stringifyJSON(value: JSONValue, indent: number): string {
  return JSON.stringify(value, null, indent > 0 ? indent : undefined) ?? 'null';
}

/** `null`, `bool`, `number`, `string`, `array`, `object` or `absent`. */
export function jsonKind(value: JSONValue): string {
  if (value === undefined) return 'absent';
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  switch (typeof value) {
    case 'boolean':
      return 'bool';
    case 'number':
      return 'number';
    case 'string':
      return 'string';
    default:
      return 'object';
  }
}

export function jsonMember(value: JSONValue, key: string): JSONValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, JSONValue>)[key]
    : undefined;
}

/** Lenient reads (`value.string`, `value.int`, …): the value as that type, or `undefined`. */
export function jsonAsString(value: JSONValue): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function jsonAsNumber(value: JSONValue): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function jsonAsInt(value: JSONValue): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

export function jsonAsBool(value: JSONValue): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function jsonAsArray(value: JSONValue): readonly JSONValue[] | undefined {
  return Array.isArray(value) ? value : undefined;
}

export function jsonAsObject(value: JSONValue): Readonly<Record<string, JSONValue>> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, JSONValue>)
    : undefined;
}

/** What was thrown, as is (`error.jsValue`): `undefined` for `null` or `undefined`. */
export function errorValue(error: unknown): JSONValue {
  return error ?? undefined;
}

export function jsonKeys(value: JSONValue): readonly string[] {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.keys(value)
    : [];
}

export function jsonItems(value: JSONValue): readonly JSONValue[] {
  return Array.isArray(value) ? (value as JSONValue[]) : [];
}

/** `value` when it is one of `cases` (an enum's cases, which are their names at runtime). */
export function jsonOneOf<T>(value: JSONValue, cases: readonly T[]): T | undefined {
  return cases.includes(value as T) ? (value as T) : undefined;
}

/** An enum case as JSON: its name. */
export function jsonOfCase<T>(value: T): JSONValue {
  return value;
}

export function jsonString(value: JSONValue): string {
  return value as string;
}

export function jsonNumber(value: JSONValue): number {
  return value as number;
}

export function jsonBool(value: JSONValue): boolean {
  return value as boolean;
}

export function jsonOfString(s: string): JSONValue {
  return s;
}

export function jsonOfNumber(n: number): JSONValue {
  return n;
}

export function jsonOfBool(b: boolean): JSONValue {
  return b;
}

export function jsonNull(): JSONValue {
  return null;
}

export function jsonAbsent(): JSONValue {
  return undefined;
}

export function jsonOfArray(xs: readonly JSONValue[]): JSONValue {
  return xs;
}

/**
 * An object of `entries`; absent values (`undefined`) are left out, as `JSON.stringify` would.
 * Each an own key: a `"__proto__"` one too (`fromEntries` defines it, where `out[key] =` would set
 * the prototype).
 */
export function jsonOfObject(entries: Readonly<Record<string, JSONValue>>): JSONValue {
  return Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined));
}

// ---- HTTP ---------------------------------------------------------------------

export type HTTPReply = {
  readonly status: number;
  readonly text: string;
  readonly headers: Readonly<Record<string, string>>;
};

/** One request over `fetch`; rejects on a network failure or when `signal` aborts. */
export async function request(
  method: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  body: string | undefined,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  directOnly = false,
): Promise<HTTPReply> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = timeoutMs > 0 ? setTimeout(abort, timeoutMs) : undefined;
  try {
    const response = await fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
      ...(directOnly
        ? ({ redirect: 'error', credentials: 'omit', cache: 'no-store' } as const)
        : {}),
    });
    const text = await response.text();
    const out: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      out[key] = value;
    });
    return { status: response.status, text, headers: out };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/**
 * `HTTPClient.download`: `request`, its body (when the status is 200–299) saved as a file the browser downloads under `name` (an `<a download>`
 * over a `blob:` URL, as `saveFile` does), typed `mimeType` or the response's own type; the bytes stay a `Blob`, never text. `text` is
 * `'saved'` once handed to the browser (a browser says nothing of where the person put it); for any other status it is the body, read whole,
 * and nothing is saved.
 */
export async function requestDownload(
  method: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  body: string | undefined,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  name: string,
  mimeType: string,
): Promise<HTTPReply> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = timeoutMs > 0 ? setTimeout(abort, timeoutMs) : undefined;
  try {
    const response = await fetch(url, { method, headers, body, signal: controller.signal });
    const out: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      out[key] = value;
    });
    if (response.status < 200 || response.status > 299) {
      return { status: response.status, text: await response.text(), headers: out };
    }
    const doc = (globalThis as { document?: Document }).document;
    if (!doc?.body) throw new Error('Bloom: nowhere to save a file here (no DOM)');
    const received = await response.blob();
    const blob = mimeType ? new Blob([received], { type: mimeType }) : received;
    const link = doc.createElement('a');
    const href = URL.createObjectURL(blob);
    link.href = href;
    link.download = name;
    link.style.display = 'none';
    doc.body.appendChild(link);
    link.click();
    link.remove();
    // Revoking at once can cancel the download the click has only just queued.
    setTimeout(() => URL.revokeObjectURL(href), 0);
    return { status: response.status, text: 'saved', headers: out };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/**
 * A request that outlives the page (`HTTPClient.beacon`): `fetch`'s `keepalive`, which the browser sends even while the
 * page is torn down (a report flushed on `visibilitychange` or `pagehide`), with its headers, unlike `navigator.sendBeacon`.
 * Nothing of the answer is read and a failure (a network error, a body past the browser's 64 KB keepalive budget) is dropped.
 */
export function requestKeepalive(
  method: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  body: string | undefined,
): void {
  try {
    fetch(url, { method, headers, body, keepalive: true }).catch(() => undefined);
  } catch {
    // A `fetch` that throws before it starts (no `fetch`, a refused URL) is the failure dropped.
  }
}

/**
 * `request`, the body handed to `onChunk` as it arrives: text a chunk at a time (decoded as a stream,
 * so a character is never split), over `fetch`'s `ReadableStream`. A status outside 200–299 has its
 * body read whole into `text`, and `onChunk` is never called. A `fetch` with no stream body (React
 * Native's) delivers the whole body as one chunk when it is there.
 */
export async function requestStream(
  method: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  body: string | undefined,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  onChunk: (chunk: string) => void,
): Promise<HTTPReply> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  // The timeout is the connection's: a stream that is flowing is not cut off by it.
  const timer = timeoutMs > 0 ? setTimeout(abort, timeoutMs) : undefined;
  try {
    const response = await fetch(url, { method, headers, body, signal: controller.signal });
    if (timer !== undefined) clearTimeout(timer);
    const out: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      out[key] = value;
    });
    if (response.status < 200 || response.status > 299) {
      return { status: response.status, text: await response.text(), headers: out };
    }
    const reader = response.body?.getReader();
    if (reader === undefined) {
      const text = await response.text();
      if (text.length > 0) onChunk(text);
    } else {
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        if (text.length > 0) onChunk(text);
      }
      const rest = decoder.decode();
      if (rest.length > 0) onChunk(rest);
    }
    return { status: response.status, text: '', headers: out };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/**
 * `HTTPClient.streamBytes`: `request`, whatever its status, the status and headers handed to `onHead` once and then the body to
 * `onChunk` as bytes (numbers 0 to 255) as it arrives, over `fetch`'s `ReadableStream`. A `fetch` with no stream body (React Native's)
 * delivers the whole body as one chunk. The timeout is the connection's: a body that is flowing is not cut off by it.
 */
export async function requestBytes(
  method: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  body: string | undefined,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  onHead: (status: number, headers: Record<string, string>) => void,
  onChunk: (bytes: number[]) => void,
): Promise<HTTPReply> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = timeoutMs > 0 ? setTimeout(abort, timeoutMs) : undefined;
  try {
    const response = await fetch(url, { method, headers, body, signal: controller.signal });
    if (timer !== undefined) clearTimeout(timer);
    const out: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      out[key] = value;
    });
    onHead(response.status, out);
    const reader = response.body?.getReader();
    if (reader === undefined) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length > 0) onChunk(Array.from(bytes));
    } else {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value !== undefined && value.length > 0) onChunk(Array.from(value));
      }
    }
    return { status: response.status, text: '', headers: out };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** A browser's page (a `document` and a `window`), where `fetch` speaks CORS; not Node's, Bun's or React Native's `fetch`. */
const inBrowser = (): boolean =>
  typeof (globalThis as { document?: unknown }).document !== 'undefined' &&
  typeof (globalThis as { window?: unknown }).window !== 'undefined';

/**
 * `HTTPClient.reachable`: whether any server answers a GET of `url`. In a browser the request is `no-cors`, a simple request with no
 * preflight that the browser sends whatever the origin and resolves, opaque, once any server answered: a server that refuses this
 * page's origin by CORS resolves it, a port where nothing listens rejects it. (A request CORS refused and one to a dead port both
 * fail with the same `TypeError: Failed to fetch`, which is why a caller asks this after a failure.) Outside a browser there is no
 * CORS: any status is an answer. Nothing of the caller's goes along. A cancellation (`signal`) throws; a failure or the timeout is
 * `false`.
 */
export async function requestReachable(
  url: string,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<boolean> {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  const timer = timeoutMs > 0 ? setTimeout(abort, timeoutMs) : undefined;
  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
      ...(inBrowser() ? { mode: 'no-cors' as const } : {}),
    });
    // The answer is all this asks: its body (none to read when opaque) is let go.
    await response.body?.cancel().catch(() => undefined);
    return true;
  } catch (error) {
    if (signal?.aborted) throw error;
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/**
 * `HTTPClient.upload`: a `multipart/form-data` request over `XMLHttpRequest` (its upload events are the progress `fetch` has none of): the text `fields`
 * and the file at `fileURL` (a `blob:` URL a picker, the camera or the recorder gave) as the part `fileField` named `fileName`. The `content-type` is the
 * browser's own (it writes the boundary); `onProgress` hears the share sent, 0 to 1; an aborted `signal` or the timeout ends it.
 */
export async function requestUpload(
  method: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  fields: Readonly<Record<string, string>>,
  fileField: string,
  fileURL: string,
  fileName: string,
  mimeType: string,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  onProgress: (share: number) => void,
): Promise<HTTPReply> {
  return requestUploadFiles(
    method,
    url,
    headers,
    fields,
    [fileField],
    [fileURL],
    [fileName],
    [mimeType],
    signal,
    timeoutMs,
    onProgress,
  );
}

/**
 * `HTTPClient.uploadFiles`: `requestUpload` with several files, one `multipart/form-data` request: the text `fields`, then each file
 * `fileURLs[i]` (a `blob:` URL a picker gave) as the part `fileFields[i]` named `fileNames[i]` of type `mimeTypes[i]`, in order. The
 * `content-type` is the browser's own (it writes the boundary); `onProgress` hears the share sent, 0 to 1; an aborted `signal` or the
 * timeout ends it.
 */
export async function requestUploadFiles(
  method: string,
  url: string,
  headers: Readonly<Record<string, string>>,
  fields: Readonly<Record<string, string>>,
  fileFields: readonly string[],
  fileURLs: readonly string[],
  fileNames: readonly string[],
  mimeTypes: readonly string[],
  signal: AbortSignal | undefined,
  timeoutMs: number,
  onProgress: (share: number) => void,
): Promise<HTTPReply> {
  const blobs = await Promise.all(fileURLs.map(async (fileURL) => (await fetch(fileURL)).blob()));
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  blobs.forEach((blob, index) => {
    const mimeType = mimeTypes[index];
    form.append(
      fileFields[index] ?? 'file',
      mimeType ? new Blob([blob], { type: mimeType }) : blob,
      fileNames[index] ?? 'file',
    );
  });
  return new Promise<HTTPReply>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [name, value] of Object.entries(headers)) {
      if (name.toLowerCase() !== 'content-type') xhr.setRequestHeader(name, value);
    }
    if (timeoutMs > 0) xhr.timeout = timeoutMs;
    const abort = () => xhr.abort();
    signal?.addEventListener('abort', abort);
    const done = () => signal?.removeEventListener('abort', abort);
    onProgress(0);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0)
        onProgress(Math.min(1, event.loaded / event.total));
    };
    xhr.onload = () => {
      done();
      onProgress(1);
      const out: Record<string, string> = {};
      for (const line of xhr
        .getAllResponseHeaders()
        .trim()
        .split(/[\r\n]+/)) {
        const at = line.indexOf(':');
        if (at > 0) out[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
      }
      resolve({ status: xhr.status, text: xhr.responseText, headers: out });
    };
    xhr.onerror = () => {
      done();
      reject(new Error('network error'));
    };
    xhr.ontimeout = () => {
      done();
      reject(new Error('timeout'));
    };
    xhr.onabort = () => {
      done();
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    };
    xhr.send(form);
  });
}

/**
 * `HTTPClient.putFileRange`: bytes `start..<end` of the file at `fileURL` (a `blob:` URL a picker gave) PUT to `url`, an absolute presigned URL,
 * over `XMLHttpRequest` (its upload events are the progress `fetch` has none of). Nothing else rides along: no header of the caller's, no
 * credentials (the URL signs exactly the part's length). `onProgress` hears the bytes sent; the status is the caller's to read, and a network
 * failure, the timeout or an aborted `signal` throws.
 */
export async function requestPutRange(
  url: string,
  fileURL: string,
  start: number,
  end: number,
  signal: AbortSignal | undefined,
  timeoutMs: number,
  onProgress: (sent: number) => void,
): Promise<HTTPReply> {
  const blob = await (await fetch(fileURL)).blob();
  const part = blob.slice(start, end);
  return new Promise<HTTPReply>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.withCredentials = false;
    if (timeoutMs > 0) xhr.timeout = timeoutMs;
    const abort = () => xhr.abort();
    signal?.addEventListener('abort', abort);
    const done = () => signal?.removeEventListener('abort', abort);
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => {
      done();
      if (xhr.status >= 200 && xhr.status < 300) onProgress(part.size);
      resolve({ status: xhr.status, text: xhr.responseText, headers: {} });
    };
    xhr.onerror = () => {
      done();
      reject(new Error('network error'));
    };
    xhr.ontimeout = () => {
      done();
      reject(new Error('timeout'));
    };
    xhr.onabort = () => {
      done();
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    };
    if (signal?.aborted) {
      abort();
      return;
    }
    xhr.send(part);
  });
}

/** The status of an `HTTPError` (thrown by `HTTPClient`), or `undefined`. */
/** `HTTPClient`'s refresh after a 401, one at a time per authorization (`stdlib/Bloom/HTTP.bloom`'s `singleFlight`). */
const flights = new WeakMap<object, { generation: number; running?: Promise<boolean> }>();

/** How many refreshes of `owner` have succeeded: a request notes it before it is sent. */
export function flightGeneration(owner: object): number {
  return flights.get(owner)?.generation ?? 0;
}

/**
 * The first caller runs `work`; whoever comes while it runs gets that same answer; a caller whose request was sent before
 * the last successful refresh (`seen` is older) needs none. A refresh that answers `false` or throws is shared the same way.
 */
export function singleFlight(
  owner: object,
  seen: number,
  work: () => Promise<boolean>,
): Promise<boolean> {
  let state = flights.get(owner);
  if (state === undefined) {
    state = { generation: 0 };
    flights.set(owner, state);
  }
  if (state.generation > seen) return Promise.resolve(true);
  if (state.running !== undefined) return state.running;
  const flight = state;
  const running = (async () => {
    let ok = false;
    try {
      ok = await work();
    } catch {
      ok = false;
    } finally {
      if (ok) flight.generation += 1;
      flight.running = undefined;
    }
    return ok;
  })();
  flight.running = running;
  return running;
}

export function errorStatus(error: unknown): number | undefined {
  const status =
    error !== null && typeof error === 'object'
      ? (error as { status?: unknown }).status
      : undefined;
  return typeof status === 'number' ? status : undefined;
}

/** The body of an `HTTPError`, or `undefined`. */
export function errorBody(error: unknown): string | undefined {
  const body =
    error !== null && typeof error === 'object' ? (error as { body?: unknown }).body : undefined;
  return typeof body === 'string' ? body : undefined;
}

/** The response of an `HTTPError` (the standard library's, or a TS client's). */
interface ErrorResponse {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly text: string;
}

/**
 * The `HTTPError` an error is (`as? HTTPError`): one `HTTPClient` threw, or a TS client's
 * whose `response` has a numeric status (Axios's: `response.data`, `response.headers`), its
 * body as text; else `undefined`.
 */
export function httpErrorFrom(
  error: unknown,
): { status: number; body: string; message: string; response: ErrorResponse } | undefined {
  if (error === null || typeof error !== 'object') return undefined;
  const e = error as {
    status?: unknown;
    body?: unknown;
    message?: unknown;
    response?: { status?: unknown; data?: unknown; headers?: unknown; text?: unknown };
  };
  const message = typeof e.message === 'string' ? e.message : '';
  const response = e.response;
  if (typeof e.status === 'number' && typeof e.body === 'string' && response !== undefined) {
    return e as { status: number; body: string; message: string; response: ErrorResponse };
  }
  if (response === null || typeof response !== 'object' || typeof response.status !== 'number') {
    return undefined;
  }
  const data = response.data ?? response.text;
  const text = typeof data === 'string' ? data : data === undefined ? '' : JSON.stringify(data);
  const headers: Record<string, string> = {};
  if (response.headers !== null && typeof response.headers === 'object') {
    for (const [name, value] of Object.entries(response.headers as Record<string, unknown>)) {
      if (typeof value === 'string') headers[name.toLowerCase()] = value;
    }
  }
  const status = response.status;
  return { status, body: text, message, response: { status, headers, text } };
}

// ---- concurrency --------------------------------------------------------------

/** A display frame in monotonic milliseconds, with a clock for a headless program. */
export function displayFrameMs(): Promise<number> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(resolve);
    else setTimeout(() => resolve(performance.now()), 16);
  });
}

/** Resolves after `ms`; rejects with a `CancellationError` when `signal` aborts first. */
export function sleepMs(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(cancellation());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(cancellation());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function cancellation(): Error {
  const error = new Error('The task was cancelled');
  error.name = 'CancellationError';
  return error;
}

export type TaskHandle<T> = {
  readonly value: Promise<T>;
  readonly signal: AbortSignal;
  cancel(): void;
};

/** Starts `work` now, with a signal that `cancel()` aborts. */
export function spawn<T>(work: (signal: AbortSignal) => Promise<T>): TaskHandle<T> {
  const controller = new AbortController();
  const value = work(controller.signal);
  // An unawaited task's failure is not an unhandled rejection: it is read through `value`.
  value.catch(() => undefined);
  return { value, signal: controller.signal, cancel: () => controller.abort() };
}

/** Whether `handle` ends (with a value or a throw) within `ms`: `withTimeout`'s race. */
export function settlesWithin<T>(ms: number, handle: TaskHandle<T>): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), Math.max(0, ms));
    const settle = () => {
      clearTimeout(timer);
      resolve(true);
    };
    handle.value.then(settle, settle);
  });
}

export function awaitAll<T>(values: readonly Promise<T>[]): Promise<readonly T[]> {
  return Promise.all(values);
}

export function isCancellation(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === 'CancellationError' || error.name === 'AbortError')
  );
}

/** The error a scoped client's request throws once its account is no longer in front (AccountScope.bloom): a cancellation. */
export function accountLeftError(account: string): Error {
  return Object.assign(new Error(`The account ${account} is no longer in front`), {
    name: 'CancellationError',
    bloomAccountLeft: account,
  });
}

/** The account of an `accountLeftError`, or `undefined` for any other error. */
export function accountLeftOf(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const account = (error as Error & { bloomAccountLeft?: unknown }).bloomAccountLeft;
  return typeof account === 'string' ? account : undefined;
}

/** A JS `Error` (`as? JSError`): its name, message and stack, or `undefined`. */
export function jsErrorFrom(
  error: unknown,
): { name: string; message: string; stack: string | undefined } | undefined {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack ?? undefined };
  }
  // Another realm's `Error` (an iframe's, a VM context's): its shape.
  if (error !== null && typeof error === 'object') {
    const e = error as { name?: unknown; message?: unknown; stack?: unknown };
    if (
      typeof e.name === 'string' &&
      typeof e.message === 'string' &&
      typeof e.stack === 'string'
    ) {
      return { name: e.name, message: e.message, stack: e.stack };
    }
  }
  return undefined;
}

/**
 * `RuntimeError(message:)`: a JS `Error` named `RuntimeError`, so TS code reads what Bloom
 * throws as an error (`instanceof Error`, `.message`, a stack trace).
 */
export function runtimeError(message: string): { readonly message: string } {
  const error = new Error(message);
  error.name = 'RuntimeError';
  return error;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    error !== null &&
    typeof error === 'object' &&
    typeof (error as { message?: unknown }).message === 'string'
  ) {
    return (error as { message: string }).message;
  }
  return String(error);
}

/** A broadcast channel of values, for `AsyncStream`. */
export type Channel<T> = {
  send(value: T): void;
  finish(): void;
  listen(each: (value: T) => void, done: () => void): () => void;
};

export function channel<T>(): Channel<T> {
  const listeners = new Set<{ each: (value: T) => void; done: () => void }>();
  let finished = false;
  return {
    send(value) {
      if (!finished) for (const l of listeners) l.each(value);
    },
    finish() {
      finished = true;
      for (const l of listeners) l.done();
      listeners.clear();
    },
    listen(each, done) {
      if (finished) {
        done();
        return () => undefined;
      }
      const l = { each, done };
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

// ---- regular expressions ----------------------------------------------------

export type RegexMatch = {
  readonly text: string;
  readonly start: number;
  readonly groups: readonly (string | undefined)[];
  readonly named: Readonly<Record<string, string>>;
};

/** `m` of `s`, its `start` in characters (JS's `index` is a UTF-16 offset). */
function matchOf(m: RegExpMatchArray, s: string): RegexMatch {
  const named: Record<string, string> = {};
  for (const [name, value] of Object.entries(m.groups ?? {}))
    if (value !== undefined) named[name] = value;
  return { text: m[0], start: characterOffset(s, m.index ?? 0), groups: m.slice(1), named };
}

const compiled = new Map<string, RegExp>();

function regex(pattern: string, flags: string): RegExp {
  const key = `${flags}/${pattern}`;
  let re = compiled.get(key);
  if (!re) {
    re = new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`);
    compiled.set(key, re);
  }
  re.lastIndex = 0;
  return re;
}

/** `undefined` when `pattern` is a valid expression; its error otherwise. */
export function regexError(pattern: string, flags: string): string | undefined {
  try {
    new RegExp(pattern, flags);
    return undefined;
  } catch (error) {
    return errorMessage(error);
  }
}

export function regexMatches(
  pattern: string,
  flags: string,
  s: string,
  limit: number,
): readonly RegexMatch[] {
  const re = regex(pattern, flags);
  const out: RegexMatch[] = [];
  for (const m of s.matchAll(re)) {
    out.push(matchOf(m, s));
    if (limit > 0 && out.length >= limit) break;
  }
  return out;
}

/** The match of `pattern` spanning all of `s` (Swift's `wholeMatch(of:)`), or `undefined`. */
export function regexWhole(pattern: string, flags: string, s: string): RegexMatch | undefined {
  const m = new RegExp(`^(?:${pattern})$`, flags.replace(/[gmy]/g, '')).exec(s);
  return m ? matchOf(m, s) : undefined;
}

export function regexReplace(
  pattern: string,
  flags: string,
  s: string,
  replacement: string,
): string {
  return s.replace(regex(pattern, flags), replacement);
}

export function regexSplit(pattern: string, flags: string, s: string): readonly string[] {
  return s.split(new RegExp(pattern, flags.replace('g', '')));
}

// ---- logging ------------------------------------------------------------------

type Sink = (level: string, subsystem: string, category: string, message: string) => void;

let sink: Sink | undefined;

/** Routes every `Logger` line to `next` (a crash reporter, a test): `undefined` restores the console. */
export function setLogSink(next: Sink | undefined): void {
  sink = next;
}

export function logLine(level: string, subsystem: string, category: string, message: string): void {
  if (sink) {
    sink(level, subsystem, category, message);
    return;
  }
  const line = `[${subsystem}${category ? `:${category}` : ''}] ${message}`;
  switch (level) {
    case 'debug':
      console.debug(line);
      break;
    case 'info':
    case 'notice':
      console.info(line);
      break;
    case 'warning':
      console.warn(line);
      break;
    default:
      console.error(line);
  }
}

/**
 * The running app's own version (`App(version:, build:)` of Package.bloom): what the host that builds
 * the app sets as `globalThis.__bloomApp` (the DOM build's entry does), and the version of an app that
 * has none otherwise.
 */
function bundle(): { version?: string; build?: number } {
  return (globalThis as { __bloomApp?: { version?: string; build?: number } }).__bloomApp ?? {};
}

export function bundleVersion(): string {
  return bundle().version ?? '0.0.0';
}

export function bundleBuild(): number {
  return bundle().build ?? 0;
}

/** A window the desktop's way fits: 768 CSS pixels wide (the web's `md`) and a fine pointer. */
const REGULAR = '(min-width: 768px) and (pointer: fine)';
/** A window wide enough for panels side by side: 1024 CSS pixels (the web's `lg`, where `AppShell` docks its sidebar). */
const WIDE = '(min-width: 1024px)';

type Media = (query: string) => MediaQueryList;

export function viewportRegular(): boolean {
  const match = (globalThis as { matchMedia?: Media }).matchMedia;
  return match ? viewportMatches(REGULAR) : false;
}

export function viewportWide(): boolean {
  const match = (globalThis as { matchMedia?: Media }).matchMedia;
  return match ? viewportMatches(WIDE) : false;
}

/** The window's own listener (`Viewport.update`), which each threshold a view asks `viewportFits` about also tells. */
let viewportChanged: (() => void) | undefined;
/** One media query for each threshold asked, kept for the window's life. */
const fitQueries = new Map<string, { query: MediaQueryList; reported: boolean }>();

export function observeViewport(onChange: () => void): void {
  viewportChanged = onChange;
  viewportMatches(REGULAR);
  viewportMatches(WIDE);
}

/** A TV: a screen with no pointer at all, which a remote's D-pad drives (a TV's browser). Without media queries (a test's document), not one. */
export function viewportTv(): boolean {
  const match = (globalThis as { matchMedia?: Media }).matchMedia;
  return match ? match('(pointer: none)').matches : false;
}

/** Share each query across views. Without media queries (a test document) everything fits. */
function viewportMatches(condition: string): boolean {
  const match = (globalThis as { matchMedia?: Media }).matchMedia;
  if (!match) return true;
  const existing = fitQueries.get(condition);
  if (existing) return existing.query.matches;
  const query = match(condition);
  const entry = { query, reported: query.matches };
  fitQueries.set(condition, entry);
  query.addEventListener('change', () => {
    // A resize can cross many thresholds, even on both axes at once.
    // Each query already reflects the new layout on the first event.
    // Publish it synchronously once, keeping input and focus in this frame.
    if (entry.reported === query.matches) return;
    for (const item of fitQueries.values()) item.reported = item.query.matches;
    viewportChanged?.();
  });
  return entry.reported;
}

export function viewportFits(width: number): boolean {
  return viewportMatches(`(min-width: ${width}px)`);
}

export function viewportFitsHeight(height: number): boolean {
  return viewportMatches(`(min-height: ${height}px)`);
}

export function isDevelopment(): boolean {
  return typeof __DEV__ !== 'undefined' ? __DEV__ : false;
}

declare const __DEV__: boolean | undefined;

// ---- localization -------------------------------------------------------------

type Catalog = Readonly<Record<string, string | Readonly<Record<string, string>>>>;

const catalogs = new Map<string, Catalog>();
let preferred: string | undefined;
/** The views reading the preferred locale (`useLocalization`), told when it changes. */
const localeListeners = new Set<() => void>();

/** Listens for the preferred locale's changes (`locale-hook.ts`'s view read). */
export function subscribeLocale(listener: () => void): () => void {
  localeListeners.add(listener);
  return () => localeListeners.delete(listener);
}

/** Merges `strings` into `locale`'s catalog: what a chunk brought earlier stays. */
function mergeStrings(locale: string, strings: unknown): void {
  const held = catalogs.get(locale);
  catalogs.set(locale, held ? { ...held, ...(strings as Catalog) } : (strings as Catalog));
}

/** The locales whose first-load strings are registered (a chunk's part alone is not a locale's catalog). */
const registered = new Set<string>();

/** Registers the strings of `locale` (`bloom build` registers the package's catalogs). */
export function registerCatalog(locale: string, catalog: unknown): void {
  mergeStrings(locale, catalog);
  registered.add(locale);
  if (bootCatalog) return;
  bootCatalog = catalog as Catalog;
  // The interface language the server asked for (`data-bloom-ui-lang`, an explicit choice such as `?hl=es`) is the locale shown from
  // the first frame, its dates and numbers too, not only the strings the page started with.
  const asked = (
    globalThis as { document?: { documentElement?: { getAttribute(name: string): string | null } } }
  ).document?.documentElement?.getAttribute('data-bloom-ui-lang');
  if (asked && preferred === undefined) preferred = asked;
  // The page's first strings: its root says their language (`<html lang>`, `dir`) from the start.
  localeChanged(currentPreferred());
}

/**
 * Where each locale's catalog is, relative to the page's base (`bloom build web` writes one file per locale, `en`'s and
 * the language's strings folded into each): the page loads the one of its locale before it is drawn, and another when
 * `Locale.prefer` names it.
 */
let catalogSources: Readonly<Record<string, string>> | undefined;
/** The first catalog registered: what a key shows while the preferred locale's catalog loads. */
let bootCatalog: Catalog | undefined;
const catalogLoads = new Map<string, Promise<void>>();
/** The locale the page's catalog was last chosen for, which the page's head loads first on the next visit. */
const LOCALE_KEY = 'bloom.locale';

export function registerCatalogSources(sources: Readonly<Record<string, string>>): void {
  catalogSources = sources;
}

/**
 * Where a web build put the strings only some chunks show (`bloom build web` splits each locale's strings by the chunks that name them):
 * `d` the folder (a part at `<d>/<locale>/<chunk>.json`), `c` the chunks that have one, and what the page's head asked for already: `l`
 * the locale and `f` its parts of the route's chunks.
 */
export interface StringParts {
  readonly d: string;
  readonly c: readonly string[];
  readonly l?: string;
  readonly f?: Readonly<Record<string, Promise<unknown>>>;
}

let stringParts:
  | {
      folder: string;
      chunks: ReadonlySet<string>;
      locale?: string;
      asked: Readonly<Record<string, Promise<unknown>>>;
    }
  | undefined;
/** The chunks that have asked for their strings: a locale chosen later loads theirs too. */
const chunksShown = new Set<string>();
const partLoads = new Map<string, Promise<void>>();

export function registerStringParts(parts: StringParts | undefined): void {
  if (!parts) return;
  stringParts = {
    folder: parts.d,
    chunks: new Set(parts.c),
    locale: parts.l,
    asked: parts.f ?? {},
  };
}

/** A chunk's strings in the catalog file's locale `name`, loaded once; one that fails to load leaves its keys as they are, never stops it. */
function loadPart(name: string, chunk: string): Promise<void> {
  const parts = stringParts;
  if (!parts) return Promise.resolve();
  const key = `${name}/${chunk}`;
  const held = partLoads.get(key);
  if (held) return held;
  const asked = parts.locale === name ? parts.asked[chunk] : undefined;
  const base = (globalThis as { __bloomApp?: { base?: string } }).__bloomApp?.base ?? '/';
  const fetched =
    asked ??
    (typeof fetch === 'function'
      ? fetch(`${base}${parts.folder}/${name}/${chunk}.json`).then((reply) =>
          reply.ok ? reply.json() : Promise.reject(new Error(`${reply.status}`)),
        )
      : Promise.resolve({}));
  const load = fetched.then(
    (strings: unknown) => mergeStrings(name, strings),
    () => {
      partLoads.delete(key);
    },
  );
  partLoads.set(key, load);
  return load;
}

/**
 * A chunk's own strings (the keys only it names), in the locale shown: a web build's chunk waits for them before it runs
 * (`await globalThis.__bloomStrings?.("<chunk>")`), so none of its views draws a key. A chunk with none, or a page that is not a build's,
 * waits for nothing.
 */
export function loadStrings(chunk: string): Promise<void> {
  if (!stringParts?.chunks.has(chunk)) return Promise.resolve();
  chunksShown.add(chunk);
  const name = catalogFor(currentPreferred());
  return name === undefined ? Promise.resolve() : loadPart(name, chunk);
}

(globalThis as { __bloomStrings?: (chunk: string) => Promise<void> }).__bloomStrings = loadStrings;

/** The catalog file's locale for `locale`: its own, its language's, else `en`'s. */
function catalogFor(locale: string): string | undefined {
  if (!catalogSources) return undefined;
  const language = locale.split('-')[0] ?? locale;
  return [locale, language, 'en'].find((l) => catalogSources?.[l] !== undefined);
}

/** Loads the catalog of `locale` when it is not loaded (the views reading the locale are told once it is). */
/** The chunks shown whose strings in `name` are not loaded (shown while the page was in another locale). */
function missingParts(name: string): string[] {
  return [...chunksShown].filter((chunk) => !partLoads.has(`${name}/${chunk}`));
}

/**
 * Loads, in the catalog file's locale `name`, the strings of every chunk shown that has none yet, and again for the chunks shown
 * while that ran, until none is left: a chunk that began loading while a language's catalog was on its way (and read the old
 * language's strings, the language then shown) has its strings in the new one by the time it is applied. A part that fails to
 * load is tried once, not again.
 */
async function loadShownParts(name: string): Promise<void> {
  const tried = new Set<string>();
  for (;;) {
    const missing = missingParts(name).filter((chunk) => !tried.has(chunk));
    if (missing.length === 0) return;
    for (const chunk of missing) tried.add(chunk);
    await Promise.all(missing.map((chunk) => loadPart(name, chunk)));
  }
}

export function loadCatalog(locale: string): Promise<void> {
  const name = catalogFor(locale);
  if (name === undefined || typeof fetch !== 'function') return Promise.resolve();
  if (registered.has(name)) {
    if (missingParts(name).length === 0) return Promise.resolve();
    return loadShownParts(name).then(() => {
      if (catalogFor(currentPreferred()) === name) announceLocale();
    });
  }
  const loading = catalogLoads.get(name);
  if (loading) return loading;
  const base = (globalThis as { __bloomApp?: { base?: string } }).__bloomApp?.base ?? '/';
  const load = fetch(`${base}${catalogSources?.[name]}`)
    .then((reply) => (reply.ok ? reply.json() : Promise.reject(new Error(`${reply.status}`))))
    // With the strings of every chunk already shown, in this locale: the page changes language whole.
    // With the strings of every chunk shown, in this locale: the page changes language whole.
    .then((catalog: unknown) =>
      missingParts(name).length > 0 ? loadShownParts(name).then(() => catalog) : catalog,
    )
    .then((catalog: unknown) => {
      registerCatalog(name, catalog);
      // A chunk shown since: its strings come before the locale is applied.
      return missingParts(name).length > 0 ? loadShownParts(name) : undefined;
    })
    .then(() => {
      // The strings of the locale shown: everything that read them draws again with them.
      if (catalogFor(currentPreferred()) === name) announceLocale();
    })
    .catch(() => {
      // Offline or gone: the strings stay as they are, and the next preference asks again.
      catalogLoads.delete(name);
    });
  catalogLoads.set(name, load);
  return load;
}

/** Each `setPreferredLocale`'s turn: a preference whose catalog is still loading when another is made is not applied. */
let preferring = 0;

/**
 * `Locale.prefer`: strings are shown in `locale` from now on. Its catalog is loaded first when the page has none of it, and the
 * locale changes once it is there, so every string and format changes in one frame, never through the fallback's words.
 */
export function setPreferredLocale(locale: string): void {
  const next = locale || undefined;
  const turn = ++preferring;
  const shown = next ?? currentLocale();
  if (catalogSources) {
    try {
      globalThis.localStorage?.setItem(LOCALE_KEY, shown);
    } catch {
      // No storage: the next visit starts from the device's locale.
    }
    const name = catalogFor(shown);
    if (
      name !== undefined &&
      (!registered.has(name) || missingParts(name).length > 0) &&
      typeof fetch === 'function'
    ) {
      // Offline or gone, it is applied all the same, its strings the fallback's.
      void loadCatalog(shown).then(() => {
        if (turn === preferring) applyPreferredLocale(next);
      });
      return;
    }
  }
  applyPreferredLocale(next);
}

function applyPreferredLocale(next: string | undefined): void {
  const before = currentPreferred();
  preferred = next;
  if (currentPreferred() !== before) announceLocale();
}

/** The locale changed, or its strings arrived: the renderer's readers and the views' subscriptions draw again. */
function announceLocale(): void {
  localeChanged(currentPreferred());
  for (const listener of [...localeListeners]) listener();
}

/** The locale strings are shown in, read where no renderer tracks it. */
function currentPreferred(): string {
  return preferred ?? currentLocale();
}

/** The locale strings are shown in: the one `Locale.prefer` set, else the device's. A binding that reads it draws again when it changes. */
export function preferredLocale(): string {
  trackLocale();
  return currentPreferred();
}

function lookup(
  key: string,
  locale: string,
): string | Readonly<Record<string, string>> | undefined {
  const exact = catalogs.get(locale)?.[key];
  if (exact !== undefined) return exact;
  const language = locale.split('-')[0] ?? locale;
  const general = catalogs.get(language)?.[key];
  if (general !== undefined) return general;
  return catalogs.get('en')?.[key] ?? bootCatalog?.[key];
}

/** The string for `key` in the preferred locale, its `{name}`s replaced; the key itself when missing. */
export function localize(
  key: string,
  args: Readonly<Record<string, string>>,
  count: number | undefined,
  inLocale?: string,
  defaultValue?: string,
): string {
  // Read even with a locale given: a catalog that arrives, or a new preference, draws the string again wherever it was made.
  trackLocale();
  const locale = inLocale ?? currentPreferred();
  // A package's key under its name (`OxyServices::notifications.title`, the compiler's for a package's own strings): its entry there
  // (the package's own where an app's entry of the same key replaced it), else the key alone.
  const at = key.indexOf('::');
  const own = at < 0 ? key : key.slice(at + 2);
  const found = lookup(key, locale) ?? (at < 0 ? undefined : lookup(own, locale));
  let text: string;
  // A key no catalog has: its default (filled as a catalog's string is), else the key itself.
  if (found === undefined) text = defaultValue ?? own;
  else if (typeof found === 'string') text = found;
  else {
    // A count of exactly 0 takes a `zero` form where the catalog has one, in every language
    // (as i18next's `_zero`), before the CLDR category (only Arabic's has `zero`).
    const category =
      count === undefined
        ? 'other'
        : count === 0 && found.zero !== undefined
          ? 'zero'
          : pluralCategory(count, locale);
    text = found[category] ?? found.other ?? own;
  }
  return text.replace(
    /\{(\w+)\}/g,
    (whole, name: string) =>
      args[name] ?? (name === 'count' && count !== undefined ? String(count) : whole),
  );
}

// The renderer's own controls (the web's bottom toolbar: Close, Send, Expand) say Bloom's words (`bloom.close`…) through this lookup.
provideCatalogLookup(localize);

/**
 * Each locale's plural rules, made once. A JS engine without `Intl.PluralRules` (React Native's
 * Hermes ships without it unless the app adds a polyfill), or a locale it cannot resolve, gets
 * i18next's own fallback (`count === 1 ? 'one' : 'other'`), so a localized string shows what
 * the app's i18next shows there instead of throwing "undefined cannot be used as a constructor".
 */
const pluralRules = new Map<string, { select(n: number): string }>();
const fallbackPluralRule = { select: (n: number) => (n === 1 ? 'one' : 'other') };

function pluralRuleFor(locale: string): { select(n: number): string } {
  let rule = pluralRules.get(locale);
  if (rule) return rule;
  try {
    rule =
      typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function'
        ? new Intl.PluralRules(locale || undefined)
        : fallbackPluralRule;
  } catch {
    rule = fallbackPluralRule;
  }
  pluralRules.set(locale, rule);
  return rule;
}

export function pluralCategory(n: number, locale: string): string {
  return pluralRuleFor(locale).select(n);
}

/**
 * Each locale's region names, made once (`Intl.DisplayNames`; `null` where the engine has none: React Native's Hermes ships
 * without it unless the app adds a polyfill).
 */
const regionNames = new Map<string, { of(code: string): string | undefined } | null>();

/**
 * The name of the region `code` (an ISO 3166-1 alpha-2 code, `ES`, or a UN M.49 one, `419`) written in `locale`
 * (`""`: the device's): `Intl.DisplayNames`' region names. `undefined` for a code that names no region, a code that is not
 * one, and an engine with no `Intl.DisplayNames` (the caller shows the code). A code is read in either case, as Kotlin and Swift read it.
 */
export function regionName(code: string, locale: string): string | undefined {
  let names = regionNames.get(locale);
  if (names === undefined) {
    try {
      names =
        typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
          ? new Intl.DisplayNames(locale === '' ? undefined : [locale], {
              type: 'region',
              fallback: 'none',
            })
          : null;
    } catch {
      names = null;
    }
    regionNames.set(locale, names);
  }
  try {
    return names?.of(code.toUpperCase());
  } catch {
    // A RangeError: the code is not a region code (`Intl.DisplayNames` is strict about its shape).
    return undefined;
  }
}

const currencyNames = new Map<string, { of(code: string): string | undefined } | null>();

/**
 * The name of the currency `code` (an ISO 4217 code, `EUR`) written in `locale` (`""`: the device's): `Intl.DisplayNames`'
 * currency names. `undefined` for a code that names no currency, a code that is not one, and an engine with no
 * `Intl.DisplayNames` (the caller shows the code). A code is read in either case, as Kotlin and Swift read it.
 */
export function currencyName(code: string, locale: string): string | undefined {
  const currency = code.toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return undefined;
  let names = currencyNames.get(locale);
  if (names === undefined) {
    try {
      names =
        typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
          ? new Intl.DisplayNames(locale === '' ? undefined : [locale], {
              type: 'currency',
              fallback: 'none',
            })
          : null;
    } catch {
      names = null;
    }
    currencyNames.set(locale, names);
  }
  try {
    const name = names?.of(currency);
    return name === currency ? undefined : name;
  } catch {
    return undefined;
  }
}

// ---- actors -------------------------------------------------------------------

/**
 * An actor's method, as Swift's actors run them: serialised and re-entrant at `await`.
 * Each call starts as a job of its own, in call order (JS's job queue is first in, first
 * out), and JS runs each stretch between two `await`s to its end, so no two of an actor's
 * stretches interleave. An `async` method does not hold the actor across an `await`: a call
 * made meanwhile runs while it waits (5 concurrent `refresh()` calls refresh 5 times, as on
 * Kotlin and Swift; one shared in-flight `Task` refreshes once, Swift's idiom). A call that
 * throws reaches only its caller. `actor` is the instance the method is isolated to: every
 * actor's calls share the one job queue, as Swift's share its cooperative pool.
 */
export function actorQueue<A, T>(actor: A, work: () => T | Promise<T>): Promise<T> {
  void actor;
  return Promise.resolve().then(work);
}

// ---- exclusive locks ----------------------------------------------------------

/** The locks of this page when the browser has no Web Locks: each name's last holder, which the next one waits for. */
const pageLocks = new Map<string, Promise<unknown>>();

type WebLocks = {
  request<T>(name: string, options: { mode: 'exclusive' }, work: () => Promise<T>): Promise<T>;
};

/**
 * `withExclusiveLock`: `work` while this origin holds `name` alone. The browser's Web Locks (`navigator.locks`) when it has
 * them, so every tab and window of the origin waits; else a queue of this page's own. A holder that throws releases the
 * lock all the same, and its error reaches only its caller.
 */
export function exclusiveLock<T>(name: string, work: () => T | Promise<T>): Promise<T> {
  const locks = (globalThis as { navigator?: { locks?: WebLocks } }).navigator?.locks;
  if (locks && typeof locks.request === 'function') {
    return locks.request(name, { mode: 'exclusive' }, async () => work());
  }
  const before = pageLocks.get(name) ?? Promise.resolve();
  const run = before.then(
    () => work(),
    () => work(),
  );
  const held = run.catch(() => {});
  pageLocks.set(name, held);
  void held.then(() => {
    if (pageLocks.get(name) === held) pageLocks.delete(name);
  });
  return run;
}

// ---- refresh ------------------------------------------------------------------

/**
 * `.refreshable { … }`'s binding: a pull writes `true`, which sets the view's refreshing
 * state and runs the action; its end (or failure) clears the state, ending the spinner.
 */
export function refreshRun<V extends boolean | (() => boolean)>(
  state: readonly [V, (value: boolean) => void],
  action: () => Promise<void> | void,
): readonly [V, (value: boolean) => void] {
  // The binding's value, or (on the DOM) a getter of it, read when the pull lands.
  const [refreshing, set] = state;
  const now = () => (typeof refreshing === 'function' ? refreshing() : refreshing);
  return [
    refreshing,
    (next) => {
      if (!next || now()) return;
      set(true);
      Promise.resolve()
        .then(action)
        .catch(() => {})
        .finally(() => set(false));
    },
  ];
}

/** The preferred locale as a renderer-owned subscription. */
export function observeLocalization(
  onChange: () => void,
  previous?: { state(): string; dispose(): void },
) {
  return previous ?? { state: preferredLocale, dispose: subscribeLocale(onChange) };
}
