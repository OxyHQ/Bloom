---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`.showCount()`'
---

- Android draws `TextEditor(…).showCount()`: the count of characters under the field at its trailing end, `count/maxLength` or the
  count alone, in the faint text (the error text while invalid), as the web does. iOS does not draw it yet.
