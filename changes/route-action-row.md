---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`PanelRoute` in AppShell and `ActionRow` in ToolbarActions'
---

- `PanelRoute` distinguishes a tab root, a linked detail and a presentation.
  Details keep their source tab selected.
- `ActionRow` moves its labelled shortcut into the existing More menu when
  its row runs out of room. Glyph buttons fold by priority.
