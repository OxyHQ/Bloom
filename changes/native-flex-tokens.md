---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `.flex("1")` and the spec's other flex tokens are drawn as grow and shrink in a stack
  (`1`, `auto` and `grow` take a weight, `initial` only shrinks, `none` does neither), instead of
  an unresolved `bloomFlex`. Outside a stack, as `.grow`, it does nothing.
