---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `@oxy.so/bloom-language/router` exports `push(href)` and `replace(href)`, which Bloom's
  `push(href:)` and `replace(href:)` compile to: a path moves through the router the outermost
  `layout()` registers (Bloom's panel-aware `useRouter()`), an `http(s)` URL opens with
  `Linking.openURL`.
