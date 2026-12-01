---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: `Text(…).textCase(.uppercase | .lowercase | .capitalize)` and `.tracking(…)` (the spec's
  tracking scale, in em) compile and draw: the text is cased in place and spaced by `letterSpacing`,
  as CSS's `text-transform` and `letter-spacing` do on the web. They were emitted as unresolved
  `Tokens.*`.
