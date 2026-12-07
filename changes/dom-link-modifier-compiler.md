---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `.link(href)` on a stack or a text (`m$link`): the compiler applies it after the rest of the chain, so every other modifier reaches the view whichever side of `.link` it is written. `.link` on a `Button` or a list row is B0960 for now. Kotlin already draws it on a stack and a text run.
