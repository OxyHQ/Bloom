---
package: '@oxy.so/bloom-language'
bump: minor
section: Breaking
---

- `ListSelectionBar` and `AppShellMenuButton` (and the bar's own `.onSelectAll` and `.onClear`) are no longer language nodes: they were spec entries no backend drew and no app used. A list's selection bar is the app's own stack of `Button`s; a shell's menu button is a `Button`.
