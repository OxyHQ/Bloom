---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a colour at a named opacity (`"error/half"`, `"card/transparent"`) is drawn at that opacity: only numbers were read, and a
  name drew the colour opaque. A ZStack's `.alignment("bottom")` written as a string is the runtime's `Align`, as `.alignment(.bottom)`
  is (it named a class the runtime does not have).
