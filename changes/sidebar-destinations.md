---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `Sidebar(railLabels: .visible)` uses a 72-point rail for short destination lists. `railLabel`, `railParent` and `inRail` let a library choose how groups and their children appear when folded. `SidebarToggle` shares the fold preference and keyboard focus with the full column and opens a temporary menu when space is limited.
- Primary and secondary destinations share the same horizontal inset in an expanded sidebar or drawer.
- `SidebarToolbar` keeps the controls at the trailing edge throughout a fold and leaves the focus ring of a title button visible.
- `CanvasPanels(waitsForPreview: true)` measures the first resting height of a bottom sheet before presenting its controls.
- `SidebarNavItem(trailingCount: true)` aligns unread counts at the end of expanded folder rows. The folded row keeps its icon badge and accessible name.
- `PanelSearch` shares the query, caret and keyboard focus between the sidebar and its panel through a `PanelSearchState`. `.caret` binds a text offset in UTF-16 units.
- `RasterMap(zoomAtGesture: true)` anchors zoom to the double tap or the midpoint of a pinch, accounting for space reserved by map panels.
