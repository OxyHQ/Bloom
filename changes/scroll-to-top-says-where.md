---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `@Environment(\.scrollToTop)` returns a `Bool`: whether the screen was away from its top (`false`: it was there, nothing moved), the
  page's scroll as Bloom knows it on every platform, so a control does one thing away from the top and another at it (Home's mark: back
  to the top, else its tabs folded) without a scroll state of the app's own. A call that ignores it is unchanged.
