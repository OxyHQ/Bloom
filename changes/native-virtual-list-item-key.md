---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `VirtualList(…).itemKey { item, index in … }` keys the list's rows and
  `.itemType { item, index in … }` gives each its recycling type (a row is only reused for a row
  of its type), as FlashList's `keyExtractor` and `getItemType` do on React Native. Rows no longer
  have to be `Identifiable` (an enum of row kinds, as Mention's feed list draws posts and cards):
  without `.itemKey` a row is keyed by its `id` when it has one, else by its index. A paging list
  pages by the same keys, and `.scrollPosition(id:)` names a row by its key's text.
