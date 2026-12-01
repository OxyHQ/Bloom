---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Environment(\.contentInsets)`: the room a full-bleed view keeps clear, as the std's
  `EdgeInsets`. That is the safe area plus the chrome the screen draws over its content (its
  header, the bottom bar), resting values, with no keyboard, and the safe area alone outside a
  screen. Mention's Videos reel keeps its caption clear of the floating bottom bar with it. Kotlin
  (the native host's chrome insets) and the DOM (the shell's measured chrome) follow in their own
  PRs.
