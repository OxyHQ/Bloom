---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A local named as another file's export (`let total` beside a sibling's `func total`) no longer
  imports that export into the emitted module, where it was unused and could collide.
