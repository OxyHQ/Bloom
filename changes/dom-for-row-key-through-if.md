---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the web a `for` row that is an `if … else` (or an `else if` chain) with an `.id(…)` on each arm is kept by that id, picked by the
  same test: the key was read only from a row that is one view, so such a row was kept by its item, and an item that is a value (a
  struct) is a new one after each edit. Every edit made the row again, with fresh `@State` and a new field: Mention's composer, whose
  box is such a row, put the caret back at the start after each key typed, so "hola" came out "aloh".
