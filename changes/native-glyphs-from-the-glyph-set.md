---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `icons.py` generates Android's `Icons.kt` and iOS's `Glyphs.generated.swift` from Bloom's glyph set
  (`runtime/web/src/glyphs.generated.ts`) instead of the deleted kit's icon components, so a new icon can be added again
  (the steps are in the native runtime API doc); the outputs are unchanged but for their header, and a test fails when
  either is stale.
