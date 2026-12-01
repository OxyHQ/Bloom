---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer (`/dom`) draws `.monospacedDigit()` (tabular figures, as React Native's
  `fontVariant`) and takes `.hitSlop()`, which draws nothing there, as react-native-web drops it.
  A colour role at an opacity (`.background("primary/10")`) is the role mixed with transparent in
  sRGB, as the React path's ink is.
