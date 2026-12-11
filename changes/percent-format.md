---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `formatted(percent: true)`: a `Double` as a fraction in the locale's percent, Swift's `.percent` (`0.123` with `fractionDigits: 0...1`
  is "12.3%" in English, "12,3 %" in Spanish, French and German, with the no-break space), and an `Int` as that many percent (`50` is
  "50%"). The same on the web (`Intl.NumberFormat` style "percent"), Android (ICU's percent instance) and iOS (`FormatStyle.percent`).
  Number formats are now built once per locale, digits and style on the web and Android, and Android rounds halves away from zero, as
  the web and iOS do (2.5 was "2").
