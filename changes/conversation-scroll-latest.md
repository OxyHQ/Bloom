---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`ConversationLines(latestLabel:)`'
---

- `ConversationLines(latestLabel: "Scroll to latest")`: the thread's button down to its end shows whenever the reader is above the end,
  not only once lines arrive while they are away. It is drawn as its arrow alone, with these words as its label, and "new messages"
  (`newMessagesLabel`) still says so when lines did arrive. `conversationJumpLabel(away:arrived:newMessages:latest:)` is the rule.
