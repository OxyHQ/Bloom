---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `useContentEdgeInsets()`, what `@Environment(\.contentInsets)` reads on React Native: the safe
  area plus Bloom `Screen`'s chrome (its header, the bottom bar), as `EdgeInsets`. Outside a
  screen it is the safe area alone.
