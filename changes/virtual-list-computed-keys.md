---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `VirtualList` resolves computed properties on a row in `.itemKey` and `.itemType`,
  including through chained modifiers. Enum rows now keep distinct keys on the web
  when a live update inserts or moves an item.
