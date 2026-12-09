---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A callback a node keeps is called through when the compiler hands it as a getter (a handler that reads
  state): `VirtualList`'s `.onEndReached` loads the next page again (it only read the function before), and so
  do `.onSubmit`, `.onClearText`, `.onDismissed`, `.onDismissAttempt`, `.onLinkPress`, `.onClose`, `.onLoad`,
  `.onError`, `.onBack`, `.onResize`, `.onMove`, `.onResizePair`, `.onToggle`, `.onPressDay`, `.onReorder`,
  `.onDragChange` and a menu's, a command's and an action's `.onPress` (`callback()` in the runtime).
- A `Dialog`'s `.scrollable()` is its own option on the DOM: its body scrolls what is taller than it, and
  `.scrollable(false)` cuts it at the dialog's edge (before, it warned that it did nothing).
