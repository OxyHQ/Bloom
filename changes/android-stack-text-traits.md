---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the coordinator, 2026-12-17: a parity fix, Android draws the texts in a stack at the stack's font as the web always has'
---

- Android: `.font`, `.weight`, `.leading` and `.tracking` on a stack or a view of the app are handed to the texts inside it
  that name none (`BloomTextTraits`), as the web's inherited font. They were reported and dropped, so those texts were drawn
  at the body's size on Android only.
