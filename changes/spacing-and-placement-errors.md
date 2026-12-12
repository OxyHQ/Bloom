---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The spacing scale and the flow are errors now in every package `bloom check`, `bloom build` and `bloom dev` check (`Options::strict_layout`, for the package's own files: a package it depends on is held by its own check, with the compiler it pins; a lone file and the compiler's fixtures keep warnings): a number where a step of the scale goes is B0511 (it was a warning; `bloom fmt --fix-only` rewrites each to its nearest step), and `.margin`, `.position`, `.zIndex` and an `.offset` by a token are B0508 errors. An offset the view computes (a drag's distance, a rail an animation moves) is motion and stays a warning. Mention, Gemies and Peable moved first (oxy's move waits for the compiler release it pins); BloomUI and the standard library need none of the four.
