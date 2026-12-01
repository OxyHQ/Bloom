---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a `JSONValue` read by a key or an index (`page["data"]?["items"]`, `items?[0]`) compiles.
  It was emitted as Kotlin's `[]` on `Any?`, which kotlinc rejected; it now reads through the std
  JSON runtime's `bloomJsonRead`, `none` when the value has no such member or element, as on the web.
