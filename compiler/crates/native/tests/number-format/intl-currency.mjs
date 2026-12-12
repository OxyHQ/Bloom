// What the web runtime (stdlib/Bloom/runtime.ts, over Node's Intl) writes for currencies, ISO 4217's and Bloom's own (Math.bloom's
// `ownCurrencies`: FAIR, ⊜, 2 to 8 decimals), one case a line: kind, locale, n, text, tab-separated. The JVM harness
// (tests/jvm/NumberFormatConformance.kt) checks Android's externs (NumberFormatExterns.kt) against it.
//   node tests/number-format/intl-currency.mjs <runtime.ts bundled as one module> <out>
// (Node runs V8's Intl, the browsers' own; the runtime's imports name no extension, so it is bundled first: bun build.)
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const rt = await import(pathToFileURL(resolve(process.argv[2])).href);

// Not en-GB, de-CH or it: their CLDR data moved between ICU4J's (77) and Node's (78): "1.2k", "1'234", Italian's "1,2K".
const locales = [
  'en',
  'en-IN',
  'es',
  'es-MX',
  'fr',
  'de',
  'nl',
  'pt-BR',
  'ja',
  'zh',
  'ko',
  'ru',
  'ar',
  'hi',
  'tr',
  'sv',
  'pl',
];
const amounts = [12.5, 0, 5, -12.5, 0.00012345, 1234567.891, 1.005];
const counts = [999, 1234, 15500, -2500000, 1250000000];
const lines = [];
const add = (kind, locale, n, text) => lines.push([kind, locale, n, text].join('\t'));
for (const locale of locales) {
  for (const n of amounts) {
    add('FAIR', locale, n, rt.formatCurrency(n, locale, 'FAIR', '⊜', 2, 8));
    add('EUR', locale, n, rt.formatCurrency(n, locale, 'EUR', '', -1, -1));
  }
  for (const n of counts) {
    add('compact FAIR', locale, n, rt.formatCompactCurrency(n, locale, 'FAIR', '⊜'));
    add('compact EUR', locale, n, rt.formatCompactCurrency(n, locale, 'EUR', ''));
  }
}
writeFileSync(process.argv[3], `${lines.join('\n')}\n`);
