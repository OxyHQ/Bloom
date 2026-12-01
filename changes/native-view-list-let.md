---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view's own `let` of a view or a list of views (`let dots = KEYS.enumerated().map { (i, k)
  in Dot(i, k) }`, Mention's ChannelInfoDialog) is drawn where the body names it (`HStack { dots }`),
  each element in turn. Before, it was reported as an expression that is not a view.
- Kotlin: a stack with no children (`VStack().frame(width: .sm, height: .sm)`, a dot) compiles: its
  content is empty, where it was left out.
