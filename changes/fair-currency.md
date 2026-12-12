---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `formatted(currency: "FAIR")`: FairCoin, a currency ISO 4217 has not, written with ⊜ where the locale writes a currency's symbol and
  spaced as CLDR spaces one (`⊜12.50` in English, `12,50 ⊜` in Spanish, `⊜ 12,50` in Dutch), with 2 to 8 decimals unless
  `fractionDigits` says otherwise. Math.bloom's `ownCurrencies` is the one register of such currencies; the web (Intl), Android (ICU's
  currency symbol) and SwiftUI (`NumberFormatter`'s) read it.
- `compact(currency:)` on `Double` and `Int`: a compact amount in a currency, ISO 4217's or Bloom's own (`⊜1.2K`, `1,2 mil €`), as
  `Intl.NumberFormat`'s compact currency writes it, on the web, Android (also before Android 11, whose ICU has no compact currency) and
  SwiftUI.
- Android's currency amounts and compact numbers round halves away from zero, as the web and iOS do (`1,250,000,000` compact was "1.2B").
- `compiler/crates/native/scripts/number-format-conformance.sh` holds Android's currency formats to the web's, string for string.
