---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'Use ThreadPanels(resize:), ThreadViewport, MailRow(rowKey:) and ToolbarAction(destructive:)'
---

- `ThreadPanels(resize:)` adds an adjustable divider with a saved width.
  `ThreadViewport` lets a virtual list use the same swipe bounds as `ThreadList`.
  `MailRow(rowKey:)` uses the thread layout and keeps attachments, selection
  and menu actions together. `ToolbarAction(destructive:)` retains the
  destructive appearance when a command moves into More.
