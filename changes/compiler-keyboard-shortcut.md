---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.keyboardShortcut("k", .command, .textFields)` on Kotlin, for a physical keyboard: the compiler emits the runtime's `BloomShortcut(key, flags…, enabled =, action =)` beside the view, with the press the view already has (a button's action or its `.onPress`; `.disabled(cond)` is `enabled`), and the generated `MainActivity` hands every key to `BloomShortcuts.dispatch` before the views see it. `.command` is Ctrl or Meta; the modifiers are held exactly; a key typed while a text field has the keyboard is the field's unless `.textFields`; one press per key down. On the DOM the same modifier is the runtime's `m$keyboardShortcut`, and `Command`, `CommandGroup` and `CommandItem` are DOM nodes (Kotlin does not draw the palette yet and says so). See [keyboard shortcuts and the command palette](../docs/keyboard-shortcuts-and-command-palette.md).
