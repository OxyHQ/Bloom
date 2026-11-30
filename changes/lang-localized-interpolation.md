---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `String(localized:)` inside a string interpolation (`"\(String(localized: "common.remove")) \(name)"`)
  is lowered and checked against the catalogs like one outside it. Before this fix it failed with B0202
  (`String` not in scope).
