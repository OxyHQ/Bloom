---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.keyboardShortcut` takes a closure and the `.scoped` flag, and `Kbd` is a DOM node. On Kotlin a closure is the action in place of the press; a key sequence, a chord written in the key's text and `.scoped` are a named problem (not a shortcut that never fires). SwiftUI says B0960 for `.keyboardShortcut` instead of calling a `bloomKeyboardShortcut` the runtime does not have.
