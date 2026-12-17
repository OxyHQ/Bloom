---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android draws `.id(…)` on a view held as a value (a `View` prop, or one a closure gives back and `if let` unwraps:
  `if let drawn = listRow(item) { drawn.id(item.messageId) }`) as Compose's `key(v) { … }` around it, as a node's `.id`. The
  Compose backend reported it as uncovered (`bloom check --platform android` failed) and apps wrapped the value in a stack to key
  it (Inbox#390). The golden `view_value_id` holds the case to kotlinc.
