---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom test` registers the package's string catalogs (its own, its `path:` dependencies' and Bloom's words) before its tests
  run, as the web page does: `String(localized:)` of a key the catalogs hold is its text in a test too, not the key (oxy's
  account screens, whose web build takes English from the catalog, failed five tests on `legal.termsOfService.title` and the like).
