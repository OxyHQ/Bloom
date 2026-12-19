---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'coordinator, 2026-12-19: drawing documented modifiers that were silently ignored, so apps match what they declared'
---

- Android tags a dialog by its `.testID("…")` and `.id(key)` (the runtime's `BloomDialog(testID:)` on its body, the DOM's `data-testid`
  and `data-bl-id`): Compose wrote nothing for either. Who writes them today: `Dialog.testID` Inbox (search-list/SavedSearchBar.bloom,
  search-list/SearchFiltersBar.bloom); `Dialog.id` no app a scan of Gemies, Mention, Allo, Inbox, Homiio, oxy and Peable found.
