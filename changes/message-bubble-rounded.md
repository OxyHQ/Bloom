---
package: '@oxy.so/bloom'
bump: minor
section: Added
---

- `MessageBubble` accepts `shape="rounded"` to keep all four corners round throughout a run.
- Quoted excerpts fit their content, align with the reply text and support keyboard navigation to the original message.
- Settled text in message and agent reply bubbles uses the width of its longest displayed line, including Markdown links. `Text fitLines` opts rich paragraph children into the same sizing.
