---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android, what a list or a pager changes recomposes only what reads it. A `.task(id:)`'s id and a `.documentTitle`'s title are read in
  scopes of their own (`BloomTask`, `BloomDocumentTitle { … }`), so a state they read (a pager's page in front) no longer recomposes the
  whole view that declares them; a list's rows are handed equal, stable values when their items are equal (`VirtualListRow` and `KeyedRow`
  are `@Immutable` data classes), so Compose skips the rows when the list recomposes; and a pager's page reads whether it is warm through a
  derived state, not the page in front itself.
