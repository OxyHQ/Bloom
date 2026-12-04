---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android, views inside a `ScrollView` now follow that scroll with `.scrollLinked`.
  The scroll’s graphics layer updates throughout the gesture, including when scrolling back.
