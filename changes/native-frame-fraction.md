---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a frame's fraction of its parent (`.frame(width: "3/4")`, React's `75%`) fills that much
  of the parent (`LengthFraction`, `fillMaxWidth(0.75f)`); it was written `Space._3/4`, three points
  divided by four, or a token that does not exist (`Space._2/3`).
