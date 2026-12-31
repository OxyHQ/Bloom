---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: '`AppShell(independentPanelColors:)`, `PanelRow`, `ShellPanel(bottomToolbar:)`, `IslandRow`, `MessageContextMenu`, `.bottomToolbar(.tabsWithAccessory)`'
---

- Inside a `PanelRow`, an inline toolbar title and status fit the height of the controls beside them.
  An `IslandRow` aligns single-line fields, buttons and button groups at the regular toolbar height.
- With `.tabsWithAccessory`, the tabs and their companion slide away together on scroll. The bar's own
  accessory keeps its width and stays interactive. Keyboard focus in the row keeps it open.
- A panel-scoped overlay in `PanelRow` can float over messages or artwork. Bloom measures its
  height and keeps the last item clear. Each panel can inherit or override the app palette
  without recolouring its neighbours.
- When a conversation panel gets short, the portrait sits beside the title and longer drafts
  scroll inside the editor, leaving room to read the last message.
- On the web, `AppShell(independentPanelColors: true)` keeps a screen's palette in its own
  panel. Navigation and neighbouring columns retain the app palette.
- The panel's optional `bottomToolbar` gives a conversation editor, a search row and a
  player the same measured overlay and glass. `ThreadPanels` accepts separate toolbars
  for the list and the reader.
- On the web `MessageContextMenu` presents a message, its quick reactions, an optional
  emoji picker and its actions together. It supports touch, pointer and keyboard input.
