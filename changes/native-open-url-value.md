---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin `@Environment(\.openURL)` is a `(URL) -> Void` where one is taken: `BloomOpenURL` implements the
  function type, so `Row(open: openURL)` needs no closure written around it, and `openURL(url) { accepted in … }`
  keeps its completion. A string key built at run time (`String(localized: item.label)`) resolves through the
  catalogs as a literal one does (a device test, `RuntimeKeyTest`, holds it).
