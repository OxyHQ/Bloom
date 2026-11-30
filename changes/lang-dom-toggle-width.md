---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM renderer's `Toggle` is a pressable that a column stretches, its 44px track at the
  start, as Bloom's React `Switch` is on the web: a toggle on its own in a column was 44px wide
  against React's 380, and a press along the row did nothing. In a row it is the track's width.
  `bench/noreact` has a `Toggles` screen: 0 parity differences, light and dark, where there were 8.
