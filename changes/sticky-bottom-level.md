---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A view held at the foot (`.sticky(.bottom)`) is over what scrolls past it at the same level as one held at the top, so it is no longer
  drawn under a sticky column beside it (the shell's right rail).
