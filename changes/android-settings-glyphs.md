---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android has the glyphs Mention's and Gemies' settings lists draw (`shoppingBag3`, `earth`, `palette`, `accessibility`, `listUnordered`, `heart`, `settings6`,
  `bankCard`, `dashboard`, `database2`, `lightbulbFlash`, `terminalBox`, `computer`): each was `Unresolved reference` in the generated Kotlin of a settings list.
