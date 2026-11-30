---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `@Environment(\.openURL)`: the runtime's `openURLAction`, a function
  rather than a getter, called as SwiftUI's `OpenURLAction` is (`openURL(url)`, `openURL(url) {
  accepted in … }`). This was B0960.
