---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `RasterMap` draws local tiles and positions markers inside the visible part of the map. `CanvasPanels` keeps the inspector and map together as a side panel becomes a sheet.
- `PanelScroll` measures a persistent toolbar and resets the list position when its scroll ID changes. `ShellPanel` keeps search or a primary action in reach while the list moves behind the controls.
- `PhotoCover` can share a measured `PhotoCaption` with the toolbar so that a long title has room to wrap. `AppShell(keepRail: true)` retains a compact sidebar while a reader is split.
- iOS apps can opt into an iPad layout with `supportsTablet`. The iPhone orientation policy stays the same.
- `CanvasPanels` can choose a shorter opening group on small phones with `compactPreviewHeight`. `panelScrollPreview` includes the drag handle, header and search bar in the opening height.
- In-page toolbars on iOS give actions the regular navigation bar size while retaining their own material.
- A sidebar badge uses the app's `sidebar.activity`, `sidebar.newOne` and `sidebar.newCount` translations for its accessible label.
