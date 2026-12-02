---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A wrapping HStack (`.wrap()`) follows its `.justify(…)` on Kotlin, line by line beside the gap,
  as Yoga places a `flexWrap` row's lines with `justifyContent`. Its lines always sat at the start,
  so Mention's profile controls (`.wrap().justify(.end)` across the width) drew the "…" at the left
  on the Pixel 8a, where React Native draws it at the right.
