---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.link(href)` on a stack (`VStack`, `HStack`): the stack is a link, drawn as it is (no ink).
  On the web it is an anchor (the address on hover, a new tab on a middle or modified click; an
  address outside the app opens in a new tab); natively a tap opens it outside the app. Its own
  `.onPress()` replaces the opening on a plain click or tap, the anchor's navigation prevented,
  as Expo Router's `<Link asChild>` does. `undefined` is no link, and `.link()` now takes it on
  every node that has one.
