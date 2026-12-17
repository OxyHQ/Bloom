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
  tidyPrice: (x: number, code: string, locale: string) => string;
  compactPrice: (x: number, code: string, locale: string) => string;
  compactCount: (n: number, code: string, locale: string) => string;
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
  activityAgo: (d: D, now: D, locale: string) => string;
  stepsAgo: (d: D, now: D) => string;
  minutesOnly: (d: D, now: D) => string;
  numericDate: (d: D, locale: string) => string;
  numericDateTime: (d: D, locale: string) => string;
  clockAMPM: (d: D, locale: string) => string;
  clock12: (d: D, locale: string) => string;
  clock24: (d: D, locale: string) => string;
  hourOnly: (d: D, locale: string) => string;
  hourNoAMPM: (d: D, locale: string) => string;
  zoned: (d: D, locale: string) => string;
  zonedLong: (d: D, locale: string) => string;
  zonedGeneric: (d: D, locale: string) => string;
  zonedOffset: (d: D, locale: string) => string;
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
// A currency ISO 4217 has not (Math.bloom's `ownCurrencies`): FairCoin, FAIR, written ⊜ with 2 to 8 decimals. Its symbol sits where
// the locale writes a currency's, spaced as CLDR spaces a symbol (never as "XXX 12.50"), plain and compact.
describe('FAIR, a currency of its own', () => {
  const nbsp = '\u00a0';
  it.each([
    ['en', '⊜12.50', '-⊜0.00012345', '⊜1.2K', '-⊜2.5M'],
    ['es', `12,50${nbsp}⊜`, `-0,00012345${nbsp}⊜`, `1,2${nbsp}mil${nbsp}⊜`, `-2,5${nbsp}M${nbsp}⊜`],
    ['fr', `12,50${nbsp}⊜`, `-0,00012345${nbsp}⊜`, `1,2${nbsp}k${nbsp}⊜`, `-2,5${nbsp}M${nbsp}⊜`],
    ['de', `12,50${nbsp}⊜`, `-0,00012345${nbsp}⊜`, `1234${nbsp}⊜`, `-2,5${nbsp}Mio.${nbsp}⊜`],
    ['ja', '⊜12.50', '-⊜0.00012345', '⊜1234', '-⊜250万'],
    ['nl', `⊜${nbsp}12,50`, `⊜${nbsp}-0,00012345`, `⊜${nbsp}1,2K`, `-⊜${nbsp}2,5${nbsp}mln.`],
    // Swiss German writes the euro "EUR": the dollar's place stands in for ⊜'s.
    ['de-CH', `⊜${nbsp}12.50`, '⊜-0.00012345', `⊜${nbsp}1234`, `-⊜${nbsp}2.5${nbsp}Mio.`],
  ])('%s', (locale, price, tiny, compact, negative) => {
    expect(f.price(12.5, 'FAIR', locale)).toBe(price);
    expect(f.price(-0.00012345, 'FAIR', locale)).toBe(tiny);
    expect(f.compactPrice(1234, 'FAIR', locale)).toBe(compact);
    expect(f.compactPrice(-2500000, 'FAIR', locale)).toBe(negative);
  });

  it('shows 2 to 8 decimals unless told otherwise, and reads its code in any case', () => {
    expect(f.wholePrice(5, 'FAIR', 'en')).toBe('⊜5.00');
    expect(f.price(1.123456789, 'FAIR', 'en')).toBe('⊜1.12345679');
    expect(f.tidyPrice(5, 'FAIR', 'en')).toBe('⊜5');
    expect(f.tidyPrice(5.125, 'fair', 'en')).toBe('⊜5.13');
    expect(f.compactCount(9999, 'FAIR', 'en')).toBe('⊜9.9K');
  });

  it('places ⊜ where the locale places a currency symbol', () => {
    for (const locale of ['en', 'es', 'fr', 'de', 'ja', 'nl', 'pt-BR', 'ar', 'hi', 'sv']) {
      const euro = (12.5).toLocaleString(locale, {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 2,
      });
      expect(f.price(12.5, 'FAIR', locale)).toBe(euro.replace('€', '⊜'));
    }
  });

  it('leaves an ISO 4217 currency compact as Intl writes it', () => {
    for (const locale of LOCALES) {
      expect(f.compactPrice(1234, 'EUR', locale)).toBe(
        (1234).toLocaleString(locale, {
          style: 'currency',
          currency: 'EUR',
          notation: 'compact',
          minimumFractionDigits: 0,
          maximumFractionDigits: 1,
        }),
      );
    }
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
    // `.timeZone(_:)`: the zone `timeZone:` names, as Intl's `timeZoneName` writes it.
    const zone = { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' } as const;
    expect(f.zoned(date, locale)).toBe(
      at.toLocaleTimeString(locale, { ...zone, timeZoneName: 'short' }),
    );
    expect(f.zonedLong(date, locale)).toBe(
      at.toLocaleTimeString(locale, { ...zone, timeZoneName: 'long' }),
    );
    expect(f.zonedGeneric(date, locale)).toBe(
      at.toLocaleTimeString(locale, { ...zone, timeZoneName: 'shortGeneric' }),
    );
    expect(f.zonedOffset(date, locale)).toBe(
      at.toLocaleTimeString(locale, { ...zone, timeZoneName: 'shortOffset' }),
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

it('names the zone a time is written in', () => {
  // 18:05 UTC on Nov 26 is 1:05 PM in New York, on its standard time.
  expect(f.zoned(date, 'en-US')).toBe('1:05 PM EST');
  expect(f.zonedOffset(date, 'en-US')).toBe('1:05 PM GMT-5');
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

// `.relativeTime(…, allowedFields:)`: the app's units, in the whole units that have passed, as `Intl.RelativeTimeFormat` writes the count a
// page gives it (`format(-Math.floor(ms / 60000), 'minute')`): fifty minutes are "50 minutes ago", never the steps' "1 hour ago".
describe('relativeTime(allowedFields:)', () => {
  const now = new Date(Date.UTC(2026, 11, 12, 12));
  const ago = (s: number) => new Date(now.getTime() - s * 1000);
  it('writes the largest allowed unit reached, never rounding up', () => {
    expect(f.stepsAgo(ago(50 * 60), now)).toBe('1 hour ago');
    expect(f.activityAgo(ago(50 * 60), now, 'en')).toBe('50 minutes ago');
    expect(f.activityAgo(ago(59 * 60 + 59), now, 'en')).toBe('59 minutes ago');
    expect(f.activityAgo(ago(110 * 60), now, 'en')).toBe('1 hour ago');
    expect(f.activityAgo(ago(23 * 3600 + 3599), now, 'en')).toBe('23 hours ago');
    expect(f.activityAgo(ago(36 * 3600), now, 'en')).toBe('yesterday');
    expect(f.activityAgo(ago(9 * 86400), now, 'en')).toBe('9 days ago');
    expect(f.activityAgo(new Date(now.getTime() + 125 * 60_000), now, 'en')).toBe('in 2 hours');
    expect(f.minutesOnly(ago(3 * 3600), now)).toBe('180 min. ago');
  });
  it('is none of the smallest unit within it', () => {
    expect(f.activityAgo(ago(30), now, 'en')).toBe('this minute');
  });
  it.each(LOCALES)('%s as Intl writes the count', (locale) => {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    expect(f.activityAgo(ago(50 * 60), now, locale)).toBe(rtf.format(-50, 'minute'));
    expect(f.activityAgo(ago(5 * 3600 + 3000), now, locale)).toBe(rtf.format(-5, 'hour'));
    expect(f.activityAgo(ago(3 * 86400 + 80000), now, locale)).toBe(rtf.format(-3, 'day'));
  });
});
