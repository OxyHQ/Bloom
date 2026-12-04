---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a field in a screen's `.bottomToolbar` (`TextField`, `Search`, `ChatComposer`) takes focus again. The
  toolbar was removed while the keyboard was up, which took the field's focus with it; it now rides above the
  keyboard while focus is inside it.
