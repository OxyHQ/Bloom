---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: `.alignSelf(.stretch)` in a `VStack` makes the view as wide as the column (its room when that is fixed, else its widest
  child's), as Yoga's `alignSelf: 'stretch'` does. Only a row honoured it: a post's date separators were as wide as their label.
