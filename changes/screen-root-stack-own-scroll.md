---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A screen whose root `VStack` holds a `ScrollView` or a list of its own (`VStack { Header(); ScrollView { … }.grow() }.bottomToolbar(…)`) is no longer wrapped in a second vertical scroll on Kotlin, which gave the list no height and drew nothing. `.screenScroll(.auto)` still asks for the wrapper by name.
