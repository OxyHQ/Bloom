---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `ResizeHandle { distance in … }` is drawn by the web and Android: the separator between two panes, the room between them in their stack (8
  across, `.frame` sets it). A drag tells the distance from where it started (reversed right to left), `.onResizeStart` and `.onResizeEnd` its
  ends, `.onNudge` the arrow keys' 16 along `.axis`; `.style(.grip)` shows the kit's 15 by 25 grip, `.style(.pill)` the 4 by 36 bar at 32% and
  55%; a `separator` named by `.label` ("Resize panels"). The Deck's separators draw the same grip (one `SeparatorGrip`, one `.bl-grip`).
- BloomUI's `AppShellPanels(id:width:minWidth:maxWidth:detailMinWidth:show:resizeLabel:list:detail:)` (`import AppShell`): a list beside its
  detail, the list's width the person's to drag within its range and kept across visits (`PanelWidths`, `KeyValueStore("bloom.panels")`); below
  `lg` one panel at a time, the one `show` names.
