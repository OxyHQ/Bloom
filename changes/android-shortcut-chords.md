---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`.keyboardShortcut("Shift+Enter", .scoped)`'
---

- `.keyboardShortcut` draws on Android a chord written in the key's text (`"Shift+Enter"`, `"Mod+K"`: its modifiers the shortcut's
  flags, `Mod` the command key, Ctrl or Meta) and `.scoped`, a shortcut that fires only while the focus is inside the view (a find
  bar's Enter and Shift+Enter; `Modifier.bloomScopedShortcut`), as the DOM does. Before, both were reported as not drawn. A key
  sequence (`"g h"`) is still the DOM's only.
