---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The standard library's `NavigationStack(action:)` is a view (`FAB(…)`), not a `Tab`; the Kotlin backend hands it to the stack's floating bar as a
  content it composes, as `BottomBar(…).action(…)`'s, so its label and glyph follow what they read.
