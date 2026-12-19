---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`ConversationLines(reveal: ConversationReveal(id:token:held:))`'
---

- `ConversationLines(reveal:)`: a line brought into view and marked (find in the thread, a search result, the source a reply quotes),
  scrolled to the list's top and ringed in the accent, 2 wide and 4 out at a 16 corner (an outline: nothing moves); `held` keeps the
  mark while the reveal is the list's, else it fades after a moment (1.6 s); a new `token` reveals the same line again. On the web,
  Android and iOS from BloomUI's one `.bloom` source.
