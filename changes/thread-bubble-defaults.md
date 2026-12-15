---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `ThreadBubble`: only `mine`, `continues` and `content` are required. The quote, the reactions, the actions, the
  selection and the presses default to none, so a thread that has no quote or selection (AlloSDK's chats) passes nothing for
  them. Callers that pass every argument draw the same.
