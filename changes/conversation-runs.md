---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- BloomUI's `Conversation` spaces and rounds a thread as iMessage and WhatsApp do: one rule for the space above every line
  (`conversationGap`: `2xs` inside a sender's run, `sm` on a change of sender, `lg` around a day's label), runs of one sender a few
  minutes apart at most (`CONVERSATION_RUN_WINDOW`, `ThreadSpeaker.at`), and bubbles tight where they meet their run's neighbours
  (`conversationRunSide`, `ThreadBubble`'s `endsRun` and `afterSeparator`).
