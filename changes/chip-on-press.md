---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `Chip { … }.onPress { … }` runs its press again, on the web and on Android: the press is the chip's Button's (`.onLongPress`
  too on Android). It sat on the box around the Button, and the Button took every tap (on the web through the nested-press rule of
  #1866), so a chip with a press did nothing: a profile's link pills, search's and Watch's chips.
