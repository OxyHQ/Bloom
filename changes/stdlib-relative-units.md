---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Date.formatted(.relativeTime(presentation:unitsStyle:))` (Swift's `.relative(presentation:unitsStyle:)`): a relative date by the kit's steps (`formatRelativeTime`: minutes, hours, days up to 26, months, years; no weeks), so eight days ago is "8 days ago", never "last week". `.numeric` always writes the number (Intl's `numeric: "always"`, ICU's `formatNumeric` on Android), `.named` a word where the language has one ("yesterday"); `.wide`, `.abbreviated` and `.narrow` are Intl's `long`, `short` and `narrow`.
