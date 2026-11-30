---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `openURLAction(url)`: what `@Environment(\.openURL)` compiles to. It opens a link with React
  Native's `Linking` (a new tab on the web) and drops a link nothing can open, as SwiftUI does.
