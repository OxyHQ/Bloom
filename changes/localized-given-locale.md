---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `String(localized: key, locale: …)` in a view's body is shown in the locale the call gives. The view's own locale was added beside
  it, and the call failed as "this parameter is given twice" (B0207); a call without `locale:` still takes the view's.
