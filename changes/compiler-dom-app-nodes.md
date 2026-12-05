---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM draws `ScrollArea`, `LinearGradient`, `Tabs`/`TabItem`, `AiChatUserMessage`/`AiChatAssistantMessage`/`AiChatMessageLine`,
  `ContextMenu` (a right click or a long press), `AmbientField`, `SuggestionStack` (the welcome deck, on a CSS scroll timeline) and a
  ZStack's `.alignment`.
- `alert` and `confirm` have a DOM implementation (`system-dialogs.web.ts`, no React), so a DOM build of an app that asks the person
  something bundles.
- A DOM build follows the modules of a dependency package that live outside the package's directory
  (`.module("Surfaces", path: "../src/ui")`), and the glyph table holds the social set's single-path icons (`ShareIcon`).
