---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime (`@oxy.so/bloom-language/dom`) exports `Avatar`, `AgentAvatar`, `Badge`, `Chip`, `EmptyState`,
  `Skeleton`, `SkeletonGroup`, `Card`, `Image`, `MessageBubble`, `TypingBubble`, `Markdown`, `VirtualList`,
  `Submenu` and `ChatComposer`, and the modifiers they take. `generate:dom` also bundles Bloom's Markdown
  parsers (`markdown-parser.generated.js`) and `scripts/generate-agent-portraits.mjs` writes the DOM's copy of
  the agent portraits (`agent-portraits.generated.ts`).
