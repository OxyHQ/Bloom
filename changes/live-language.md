---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- `Locale.prefer` redraws every localized string and formatted date in place, in one flush and with nothing mounted again: on the web the
  standard library's `localize`, `preferredLocale` and formats read one locale signal the DOM runtime owns (`locale.ts`, through
  `locale-signal.web.ts`), so a helper's `String(localized:)` redraws too; a value a view places that a Bloom function, method or computed
  property makes as a `String` (a helper that localizes, `date.formatted()`) is a getter. A locale whose catalog is not loaded changes once
  it arrives, never through the fallback's words. The page's `<html lang>` and `dir` follow it (right to left for Arabic, Hebrew, Persian…).
  On Android the formats and plural rules of `""` read the app's language (state, so they recompose), and the layout direction and the
  configuration's locale follow it without rebuilding the screens.
- A format given no locale (`date.formatted()`, `n.formatted()`, a relative date, a comparison of strings) is written in the app's language
  (`Locale.prefer`), not the device's.
