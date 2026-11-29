---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `useLocale()`: the locale a view is drawn in, `{ identifier }`, from the nearest Bloom locale
  provider (else the device's), what `@Environment(\.locale)` compiles to.
