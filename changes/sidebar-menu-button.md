---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `SidebarMenuButton(state:label:)`: the round button a root screen leads its top toolbar with in a narrow window, opening
  the sidebar's drawer; not drawn from `md`, where the sidebar is on screen. `SidebarState` gains `open`, `show()` and
  `hide()` for the drawer, which the shell's `.navOpen` binds. Apps no longer keep their own menu button and drawer state.
