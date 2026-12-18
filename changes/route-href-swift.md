---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- iOS: the runtime builds again. `routeHref` (what `navigate(…)` goes to) indexed a `String` by what the runtime's own
  `firstIndex(of:)` answers, an `Int`, and Xcode stopped at "cannot subscript String with an integer range"; it splits the address at
  its `#` and `?` instead.
