---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `push(href:)` and `replace(href:)` keep the address's fragment (`/c/1#cs=…`): the entry's address carries it, so the address
  bar shows it, a reload (whose saved history holds the paths) keeps it, Back to it brings it back, and `Browser.fragment`
  reads it. `@Environment(\.pathname)` is still the path alone.
