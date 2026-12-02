---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Kotlin: the runtime's glyph set is one file per glyph (`crates/native/scripts/glyphs/<name>.txt`),
  and `Icons.kt` lists the glyphs sorted by name, so two changes adding a glyph each no longer
  conflict. A test fails when `Icons.kt` is not what `scripts/icons.py` writes.
