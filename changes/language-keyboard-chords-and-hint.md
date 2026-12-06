---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.keyboardShortcut` on the DOM reads the kit's chord grammar (`chord.ts`, converted from `src/kbd/chord.ts`): the key may carry its modifiers (`"Mod+K"`), a space makes a sequence (`"g h"`, within a second), the key matches by the physical key where the layout types something else, a closure runs in place of the press (`.keyboardShortcut("j") { … }`, a key hook on any view), and `.scoped` makes it live only while the focus is inside the view. `Kbd("Mod+K")` draws a shortcut's hint on a pill as the platform writes it (`⌘K`, `Ctrl+K`), a pill for each step of a sequence.
