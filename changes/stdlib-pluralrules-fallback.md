---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `String(localized:count:)` and `Locale.pluralCategory` no longer throw where `Intl.PluralRules`
  is missing. React Native's Hermes ships without it unless the app adds a polyfill, and a view
  showing a plural string crashed with "undefined cannot be used as a constructor". Such an
  engine, or a locale it can't resolve, now gets i18next's own fallback (`one` for 1, else
  `other`), so the string matches what the app's i18next shows there. Each locale's rules are
  also made once instead of on every lookup.
