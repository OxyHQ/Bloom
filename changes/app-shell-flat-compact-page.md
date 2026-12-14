---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- BloomUI's `AppShell(presentation: .flat)` draws its compact page (below `lg`, the reveal drawer's page) on the window's own colour, as its
  columns from `lg` are, not in the card's: `AiChatShell` takes `plain: true` for a page that is no card (the DOM's `.bl-chat-shell[data-plain]`,
  Android's background in both schemes). A phone's page in accounts was lighter than the original's.
