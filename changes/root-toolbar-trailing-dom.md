---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`environmentValues.rootToolbarTrailing`'
---

- `environmentValues.rootToolbarTrailing`: a builder a shell gives the views it holds (`.rootToolbarTrailing { … }`). Every top toolbar built there,
  a pushed screen's too, ends its trailing row with its own (`.bl-top-toolbar-root-trailing`), after the screen's actions; a sheet resets it, and a
  dialog, a section and a media toolbar draw none.
