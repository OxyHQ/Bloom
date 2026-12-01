---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- A className written as `cn(…)` or `clsx(…)` is converted when it is static strings plus at most
  one choice: a ternary of two static strings (or an absent branch), or `test && 'class'`. The
  choice's condition may be a plain read or a string's own pure method (`!name.trim()`). In the
  parity corpus, the call is replaced by its classes, with the choice decided by the region's
  condition hole. (Its code already shipped in 0.11.0, whose notes left it out.)
