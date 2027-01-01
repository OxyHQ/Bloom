---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On Android, a pressable view that reads or asks for its own focus (`.onFocusChange`, `.focused($x)`, `.defaultFocus()`) now hears it and takes it, whatever order the modifiers are written in. They were put inside the press, which is the view's focus target, where Compose's focus observer and requester reach nothing: a TV tile written `.focusable().onFocusChange { … }.onPress { … }` never knew it was focused, and its `.defaultFocus()` never took the focus.
