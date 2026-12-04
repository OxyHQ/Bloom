---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A shell is a view that takes its page as content, SwiftUI's way: `AppLayout { content }` in a
  `.bloom` shell (`AppLayout(content)` in TS) draws Bloom's `AppShell` where the view is placed,
  the page drawn as a screen in the panel that holds the navigator, Back the shell's own
  (`AppLayout.onBack`). A page says which panel fills the row while it is in front with
  `.expandedPanel(.main)` (Bloom's `panelLayout.expandedPanel`), from any node, as `.title` rises.
- `AppLayout` takes `.drawer(.overlay | .reveal)`, `.gutter(space)`, `.panelGap(space)` and
  `.reserveBottomBarSpace()`; a `Panel` takes `.sticky()`, `.hideBelow(breakpoint or points)`,
  `.panelAppearance(.solid | .plain)`, `.panelChrome(.elevated | .border | .none)` and
  `.bottomToolbar { … }` (Bloom's panel `bottomBar`), and its widths take points (`.width(620)`).
