---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws `.pressFade()`: the view fades while pressed as react-native-web's
  `TouchableOpacity` fades it (to its opacity, 0.2 without one, over 150 ms on a pointer and at once
  on a key; back over 250 ms on release, to its own `.opacity()` if it has one). Before, it was B0960.
