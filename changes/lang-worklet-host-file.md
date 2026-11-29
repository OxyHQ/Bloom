---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `.bloom` module with a Reanimated worklet (`useDerivedValue { … }`, `useAnimatedStyle { … }`)
  builds in development under Jest and Metro: the worklets plugin reads the file it transforms,
  and the adapters' host name (`<file>.bloom.ts`) is not on disk (ENOENT). While a `.bloom`
  module is transformed, its host name now reads as its compiled code.
