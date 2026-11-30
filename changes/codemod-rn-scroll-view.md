---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- React Native's `ScrollView` converts to the language's `ScrollView`. It carries the keyboard
  taps, the indicators, the content view's classes or style, and the testID; anything else stays
  JSX. Outside a Screen, the language's ScrollView is React Native's own (#1255). The parity
  corpus now draws React Native's `ScrollView` through NativeWind's, as an app's preset does, and
  folds its `contentContainerStyle` as a style.
