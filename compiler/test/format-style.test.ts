/**
 * The stdlib's FormatStyle: each form writes exactly what the TS it replaces writes, through
 * Intl, in English, Spanish, Japanese and Arabic.
 */

type D = Date;

// Required, not imported: see bloom.cost.test.tsx.
const f = require('./packages/format-app/Sources/App/FormatStyle.bloom') as {
  number: (x: number, locale: string) => string;
  atMostOne: (x: number, locale: string) => string;
  exact: (x: number, locale: string) => string;
  fixed: (x: number) => string;
  price: (x: number, code: string, locale: string) => string;
  wholePrice: (n: number, code: string, locale: string) => string;
  percent: (x: number, locale: string) => string;
  wholePercent: (x: number, locale: string) => string;
  intPercent: (n: number, locale: string) => string;
  monthDay: (d: D, locale: string) => string;
  longDate: (d: D, locale: string) => string;
  clock: (d: D, locale: string) => string;
  styled: (d: D, locale: string) => string;
  dateOnly: (d: D, locale: string) => string;
  plain: (d: D, locale: string) => string;
  relative: (d: D, now: D) => string;
  numericDate: (d: D, locale: string) => string;
  numericDateTime: (d: D, locale: string) => string;
  clockAMPM: (d: D, locale: string) => string;
  clock12: (d: D, locale: string) => string;
  clock24: (d: D, locale: string) => string;
  hourOnly: (d: D, locale: string) => string;
  hourNoAMPM: (d: D, locale: string) => string;
};

const LOCALES = ['en', 'es', 'ja', 'ar'];

// `formatted(percent: true)`: a fraction in percent, as Swift's `.percent` and Intl's style "percent" write it, the locale's own
// spacing included (a no-break space before the sign in Spanish, French and German; Arabic's direction marks around it).
describe('percent', () => {
  const nbsp = '\u00a0';
  it.each([
    ['en', '12.3%', '50%', '-4.6%'],
    ['es', `12,3${nbsp}%`, `50${nbsp}%`, `-4,6${nbsp}%`],
    ['fr', `12,3${nbsp}%`, `50${nbsp}%`, `-4,6${nbsp}%`],
    ['de', `12,3${nbsp}%`, `50${nbsp}%`, `-4,6${nbsp}%`],
  ])('%s', (locale, tenths, half, negative) => {
    expect(f.percent(0.123, locale)).toBe(tenths);
    expect(f.percent(0.5, locale)).toBe(half);
    expect(f.percent(-0.0456, locale)).toBe(negative);
    expect(f.wholePercent(0.123, locale)).toBe(f.intPercent(12, locale));
    expect(f.intPercent(50, locale)).toBe(half);
  });

  it.each(['en', 'es', 'fr', 'de', 'ar', 'ja'])('%s as Intl writes it', (locale) => {
    for (const x of [0.123, 0.5, -0.0456, 1, 12.345, 0]) {
      expect(f.percent(x, locale)).toBe(
        x.toLocaleString(locale, {
          style: 'percent',
          minimumFractionDigits: 0,
          maximumFractionDigits: 1,
        }),
      );
      expect(f.wholePercent(x, locale)).toBe(x.toLocaleString(locale, { style: 'percent' }));
    }
    for (const n of [0, 7, 50, 100, 250]) {
      expect(f.intPercent(n, locale)).toBe((n / 100).toLocaleString(locale, { style: 'percent' }));
    }
  });

  it('keeps one format per locale, digits and style', () => {
    expect(f.percent(0.25, 'en')).toBe('25%');
    expect(f.number(0.25, 'en')).toBe('0.25');
    expect(f.percent(0.25, 'en')).toBe('25%');
  });
});
const ms = Date.UTC(2026, 10, 26, 18, 5, 9);
const date: D = new Date(ms);

describe.each(LOCALES)('%s', (locale) => {
  it('writes numbers as toLocaleString does', () => {
    for (const x of [1234.5678, 0.5, -42, 1e6]) {
      expect(f.number(x, locale)).toBe(x.toLocaleString(locale));
      expect(f.atMostOne(x, locale)).toBe(x.toLocaleString(locale, { maximumFractionDigits: 1 }));
      expect(f.exact(x, locale)).toBe(
        x.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      );
    }
  });

  it('writes currencies as Intl does', () => {
    expect(f.price(1234.5, 'USD', locale)).toBe(
      (1234.5).toLocaleString(locale, { style: 'currency', currency: 'USD' }),
    );
    expect(f.price(99, 'EUR', locale)).toBe(
      (99).toLocaleString(locale, { style: 'currency', currency: 'EUR' }),
    );
    expect(f.wholePrice(1500, 'JPY', locale)).toBe(
      (1500).toLocaleString(locale, { style: 'currency', currency: 'JPY' }),
    );
  });

  it('writes dates field by field, and in styles, as Intl does', () => {
    const at = new Date(ms);
    expect(f.monthDay(date, locale)).toBe(
      at.toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }),
    );
    expect(f.longDate(date, locale)).toBe(
      at.toLocaleDateString(locale, {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'Asia/Tokyo',
      }),
    );
    expect(f.clock(date, locale)).toBe(
      at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }),
    );
    // `.hour(.twoDigits(amPM: .abbreviated))`: the locale's clock, as Swift's (Intl with no
    // `hour12`), with its AM/PM where that clock has one.
    expect(f.clockAMPM(date, locale)).toBe(
      at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }),
    );
    // A style's `.locale(_:)` with an `HourCycle`: that clock, Intl's `hourCycle`.
    expect(f.clock12(date, locale)).toBe(
      at.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h12',
        timeZone: 'UTC',
      }),
    );
    expect(f.clock24(date, locale)).toBe(
      at.toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: 'UTC',
      }),
    );
    expect(f.styled(date, locale)).toBe(
      at.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }),
    );
    expect(f.dateOnly(date, locale)).toBe(
      at.toLocaleDateString(locale, { dateStyle: 'long', timeZone: 'UTC' }),
    );
    expect(f.plain(date, locale)).toBe(
      at.toLocaleString(locale, {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'UTC',
      }),
    );
  });
});

it('keeps formatted(fractionDigits: n) as toFixed, and .relative', () => {
  expect(f.fixed(3.14159)).toBe('3.14');
  expect(f.relative(date, new Date(ms + 120_000))).toBe('2 minutes ago');
});

it("writes DateStyle.numeric as Swift does: the full year, not Intl's short style", () => {
  // Swift's `Date.FormatStyle(date: .numeric)` in en_US: "11/26/2026", and with
  // `time: .shortened` "11/26/2026, 6:05 PM" (Intl's `short` style would write "11/26/26").
  expect(f.numericDate(date, 'en-US')).toBe('11/26/2026');
  expect(f.numericDateTime(date, 'en-US')).toBe('11/26/2026, 6:05 PM');
  expect(f.numericDate(date, 'es')).toBe('26/11/2026');
});

it("writes an hour without its AM/PM for amPM: .omitted, in the locale's clock", () => {
  // Swift's `.hour(.defaultDigits(amPM: .omitted))` in en_US at 18:05 is "6"; a 24-hour locale's is "18".
  expect(f.hourOnly(date, 'en-US')).toBe('6');
  expect(f.hourNoAMPM(date, 'en-US')).toBe('6:05');
  expect(f.hourNoAMPM(date, 'es')).toBe('18:05');
  expect(f.clock12(date, 'en-US')).toBe('06:05 PM');
  expect(f.clock12(date, 'es')).toBe('06:05 p. m.');
  expect(f.clockAMPM(date, 'en-US')).toBe('06:05 PM');
  expect(f.clockAMPM(date, 'es')).toBe('18:05');
  expect(f.clock24(date, 'en-US')).toBe('18:05');
});
