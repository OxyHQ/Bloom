---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws the AI chat's own turns: `AiChatUserMessage` (the question on the neutral surface, end-aligned
  with the web's bleed), `AiChatAssistantMessage` (the reply's blocks, no surface) and `AiChatMessageLine` (a paragraph, a
  `.tint(.secondary)` status line, `.selectable(false)`, or a block), with the web's reveal (`animate`) and the app's own
  `actions` and `feedback` rows as views.
- `AmbientField({ entrance, paused, intensity, layout, state })`: the colour field behind the welcome and the chat, drawn on
  one canvas in the draw phase (no recomposition per frame, no blur, redrawn at 30 Hz, still when the system's animations are
  off), on Kotlin. The spec entry is hand-written until the TypeScript side lands.
