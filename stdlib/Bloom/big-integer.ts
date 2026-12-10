// `BigInt.bloom`'s externs (`extern module "./big-integer"`): exact integers of any size over the platform's own `bigint`, each
// value handed across as its canonical decimal text (an optional `-`, no leading zeros, never `-0`). No React, no document: it runs
// wherever JavaScript does (the DOM, Bun's tests, Node).

const big = (text: string): bigint => BigInt(text);
const text = (value: bigint): string => value.toString();

/** `text` as a canonical integer, or undefined for anything that is not one (spaces around it are allowed, a `+` too). */
export function bigParse(input: string): string | undefined {
  const trimmed = input.trim();
  if (!/^[+-]?[0-9]+$/.test(trimmed)) return undefined;
  const value = big(trimmed.startsWith('+') ? trimmed.slice(1) : trimmed);
  return text(value);
}

/** An `Int` (a whole number within the double's exact range) as an integer; a fraction is truncated toward zero. */
export function bigOfInt(n: number): string {
  return Number.isFinite(n) ? text(BigInt(Math.trunc(n))) : '0';
}

export const bigAdd = (a: string, b: string): string => text(big(a) + big(b));
export const bigSub = (a: string, b: string): string => text(big(a) - big(b));
export const bigMul = (a: string, b: string): string => text(big(a) * big(b));
export const bigNeg = (a: string): string => text(-big(a));
export const bigPow = (a: string, exponent: number): string =>
  text(big(a) ** BigInt(Math.max(0, Math.trunc(exponent))));
export const bigCompare = (a: string, b: string): number => {
  const x = big(a);
  const y = big(b);
  return x < y ? -1 : x > y ? 1 : 0;
};

/** The remainder of truncating division (its sign the dividend's, as Swift's `%`). Throws on a zero divisor. */
export const bigRem = (a: string, b: string): string => text(big(a) % big(b));

/**
 * `a / b` rounded as `rounding` says: `down` (toward zero, Swift's `/`), `up` (away from zero), `floor`, `ceiling`, `halfUp` (a half away from
 * zero) or `halfEven` (a half to the even neighbour, a banker's rounding). Throws on a zero divisor.
 */
export function bigDiv(a: string, b: string, rounding: string): string {
  const x = big(a);
  const y = big(b);
  const q = x / y;
  const r = x % y;
  if (r === 0n) return text(q);
  const negative = x < 0n !== y < 0n;
  const away = negative ? q - 1n : q + 1n;
  const absR = r < 0n ? -r : r;
  const absY = y < 0n ? -y : y;
  const twice = absR * 2n;
  switch (rounding) {
    case 'up':
      return text(away);
    case 'floor':
      return text(negative ? away : q);
    case 'ceiling':
      return text(negative ? q : away);
    case 'halfUp':
      return text(twice >= absY ? away : q);
    case 'halfEven':
      if (twice > absY) return text(away);
      if (twice < absY) return text(q);
      return text(q % 2n === 0n ? q : away);
    default:
      return text(q);
  }
}

/** The integer as an `Int` when a double holds it exactly (±2^53 - 1), else undefined. */
export function bigToInt(a: string): number | undefined {
  const value = big(a);
  return value <= BigInt(Number.MAX_SAFE_INTEGER) && value >= BigInt(Number.MIN_SAFE_INTEGER)
    ? Number(value)
    : undefined;
}

/** The locale's decimal separator, from how it writes 1.5 (`.` when it cannot say). */
function decimalSeparator(locale: string | undefined): string {
  try {
    const part = new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal');
    return part?.value ?? '.';
  } catch {
    return '.';
  }
}

/**
 * `units` (an integer of `scale` decimals: base units) as the locale writes the number, exactly: rounded half away from zero to
 * `maxFraction` decimals, at least `minFraction` kept, the whole part grouped as the locale groups (`grouping`). The whole part is
 * formatted from the `bigint` itself, never a double, so no digit is lost however large it is.
 */
export function bigFormat(
  units: string,
  scale: number,
  locale: string,
  minFraction: number,
  maxFraction: number,
  grouping: boolean,
): string {
  const tag = locale === '' ? undefined : locale;
  const s = Math.max(0, Math.trunc(scale));
  const max = Math.max(0, Math.min(Math.trunc(maxFraction), 100));
  const min = Math.max(0, Math.min(Math.trunc(minFraction), max));
  let value = big(units);
  // Down to `max` decimals, rounded half away from zero; up to them, exact.
  if (s > max) value = big(bigDiv(text(value), text(10n ** BigInt(s - max)), 'halfUp'));
  const decimals = Math.min(s, max);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const unit = 10n ** BigInt(decimals);
  const whole = abs / unit;
  let fraction = decimals > 0 ? (abs % unit).toString().padStart(decimals, '0') : '';
  fraction = fraction.padEnd(min, '0');
  while (fraction.length > min && fraction.endsWith('0')) fraction = fraction.slice(0, -1);
  // A negative amount under 1 keeps its sign, which its whole part (0) cannot carry.
  const signed = negative && whole !== 0n ? -whole : whole;
  let wholeText: string;
  try {
    wholeText = new Intl.NumberFormat(tag, {
      useGrouping: grouping,
      maximumFractionDigits: 0,
    }).format(signed);
  } catch {
    wholeText = signed.toString();
  }
  if (negative && whole === 0n) wholeText = `-${wholeText}`;
  return fraction === '' ? wholeText : `${wholeText}${decimalSeparator(tag)}${fraction}`;
}
