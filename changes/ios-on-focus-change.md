---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: the runtime compiles again: `.onFocusChange` reads the view's own focus state (`@FocusState` and `.focused`) and tells each change. It called an `onFocusChange` SwiftUI does not have ("cannot find 'onFocusChange' in scope"), which stopped every iOS build, a new app's included.
