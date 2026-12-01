---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `@Environment(\.sidebar)`: the app shell's sidebar as a view below it sees it, Bloom's
  `useAppShell()`. `isAvailable` is whether it is a drawer here, `isOpen` whether it is open, and
  `toggle()`, `open()` and `close()` move it; outside a shell it is unavailable and they do nothing.
  On TS it is `useShellSidebar()` from `@oxy.so/bloom-language/router` (also exported, with its
  `ShellSidebar` type).
