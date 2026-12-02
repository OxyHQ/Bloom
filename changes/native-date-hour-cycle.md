---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `Date.formatted(_:)` honours `DateFormat.locale(_:)` and the hour's AM/PM as the
  TypeScript runtime does. The format's locale wins over `formatted`'s `locale:`, its
  `Locale.HourCycle` sets the clock (`.oneToTwelve` is "06:30 PM" in a 24-hour language), a
  two-digit hour keeps two digits, and `.hour(.twoDigits(amPM: .omitted))` writes no AM/PM. Before,
  the device's language chose the clock, so Mention's event time read "18:30" where React showed
  "06:30 PM".
