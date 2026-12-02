---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `Menu`'s trigger keeps to the start of its stack's cross axis (the top of a row, the
  leading side of a column) whatever the stack's `.align`, as React Native's trigger does (Bloom's
  `TriggerSlot` wraps it in `alignSelf: 'flex-start'`). Mention's trend rows drew their ⋯ centred,
  one label line below React's; the menu's own `.alignSelf(…)` still overrides it.
