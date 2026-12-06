---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Locale.localizedString(forRegionCode:)`: the name of a country or region in the locale's language (`Locale.current.localizedString(forRegionCode: "DE")` is "Alemania" in Spanish), `none` for a code that names none (`?? code` shows the code). Swift's own API: `Intl.DisplayNames` on the web, `java.util.Locale.getDisplayCountry` on Android, Foundation's on iOS. An ISO 3166-1 alpha-2 or UN M.49 code, in either case.
