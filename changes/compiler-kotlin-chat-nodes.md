---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `MessageBubble`, `TypingBubble` and `Markdown`: a bubble from each side with
  its place in a run, three typing dots, and a reply as blocks (headings, lists, quotes, rules, code
  blocks) and spans (strong, emphasis, strike, code, links), still-arriving text closed as it will close
  with `.streaming()`, a link's action with `.onLinkPress`. `AgentAvatar`, `ChatEmptyState` and
  `InlineMarkdown` are still reported.
