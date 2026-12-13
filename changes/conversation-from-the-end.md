---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- BloomUI's `ConversationLines` starts from its newest line, as iMessage does (`.defaultScrollAnchor(.bottom)`): a short thread rests over
  the composer, a long one opens at its end, the end holds while lines arrive, and a reader who scrolled up gets a "new messages" button
  (`newMessagesLabel`) instead of being moved. It no longer scrolls itself to the tail on every change. A `header` stands over the first line
  so the thread stays its screen's root and scroll.
