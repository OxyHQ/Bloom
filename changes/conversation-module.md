---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `Conversation` module (docs/conversation.mdx): one conversation screen for every app that has chats. The thread's list
  (`ConversationLines`: opened at the newest line and following it, the earlier pages' line, a tail slot, the ambient field), the
  bubble (`ThreadBubble`) with its runs, quote, reactions and hover actions, the day label (`ChatTranscript`, `visitDateBreaks`,
  `threadDayLabel`), the skeleton, "is typing" (`ThreadWorking`, `ThreadDots`), the long-press menu (`ConversationTurnMenu`), the
  messaging bar (`ConversationBar`, `ConversationReplyBar`) and the toolbar (`conversationToolbar`). Gemies' chats and Allo's (and so
  Mention's `/chat`) draw it; the thread pieces moved here from Gemies' SDK.
