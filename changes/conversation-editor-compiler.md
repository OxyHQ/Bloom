---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `ConversationEditor` binds a conversation draft to a shared editor with optional
  attachments, suggestions and dictation. `ConversationMessage` accepts quoted
  replies, a desktop action menu, reactions and temporary, nonselectable lines.
  `ConversationScreen` can follow a growing reply while the reader is at the end.
- A bounded `AppShell` can pair `keepRail` with `drawer: .reveal` and use
  `SidebarCloseButton` in its drawer. Pass `keepRail: threadSplit()` to keep a
  short landscape phone in a single pane.
