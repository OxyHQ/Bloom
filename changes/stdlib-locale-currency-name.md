---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Locale.localizedString(forCurrencyCode:)`'
---

- `Locale.localizedString(forCurrencyCode:)`: the name of a currency (an ISO 4217 code, `EUR`) in the locale's language, beside
  `localizedString(forRegionCode:)` and built the same way: `Intl.DisplayNames` (type `currency`) on the web,
  `java.util.Currency.getDisplayName` on Android, Foundation's on iOS. `none` for a code that names no currency, and where the
  engine has no names (the caller shows the code: `Locale.current.localizedString(forCurrencyCode: code) ?? code`).
