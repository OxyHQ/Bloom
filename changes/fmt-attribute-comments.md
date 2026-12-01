---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloomc fmt`: a comment inside an attribute's arguments (`@Query(\n  // why\n  key: k)`) is
  written once. Every run copied it again into the next element (a `@Query`'s closure), so the
  file grew by a line per run.
