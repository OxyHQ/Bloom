---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, `.hitSlop` on a `Menu`'s trigger widens the menu's press, as on React Native, where
  Bloom makes the trigger a Pressable (`pressableTrigger`) with that `hitSlop`. Mention's widget ⋯
  menus (`WidgetItemMenu`) use it. A trigger with its own `.onPress` keeps the slop on that press.
