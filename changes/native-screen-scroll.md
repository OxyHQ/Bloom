---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- On Kotlin, a screen whose root is a `VStack` scrolls in its own viewport, as `.screenScroll(.auto)` (the default) does on React Native. The stack is drawn in a `ScrollView`, which keeps the floating header's and the bar's room at either end, so the content no longer starts under the header. `.screenScroll(.content)` and `.screenScroll(.none)` leave the root as it is. A list at the root still scrolls itself.
