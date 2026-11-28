---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `String(localized: "key", defaultValue: "…")` and `String.localized(_:args:count:locale:defaultValue:)`. A key no catalog has shows its default, with `{name}`s and `{count}` filled; without one it shows the key. That is i18next's order. A key missing from the catalogs is then a warning (B0843), not B0840; a known key is checked as before. The runtime's `localize` takes the default as its fifth argument.
