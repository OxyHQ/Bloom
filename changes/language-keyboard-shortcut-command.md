---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.keyboardShortcut("k", .command, .textFields)`: a universal interaction modifier, a physical key that presses the view. The flags are `.command` (Cmd on Apple platforms, Ctrl elsewhere), `.control`, `.option`, `.shift` (held exactly) and `.textFields` and `.global` (live while a text field has the keys, and over a modal). On the DOM it is one capture-phase `keydown` listener on the document, added with the first shortcut and removed with the last; a key typed in a text field is the field's unless the shortcut says so; a page under a modal (`inert`) waits unless the shortcut is global; a disabled view takes none; it goes with its view; the handled key has its default prevented. A page with no shortcut carries none of it. The React renderer draws nothing for it (the method exists so a file that uses it does not throw). See [keyboard shortcuts and the command palette](../docs/keyboard-shortcuts-and-command-palette.md).
- `Command`, `CommandGroup` and `CommandItem` on the DOM (`src/dom/command.ts`): the command palette the spec already had for React, a Dialog with a combobox over a listbox, arrow, Home, End and Enter keys, a search over the label, subtitle and keywords (or the app's `.filter`), `.query`, `.placeholder`, `.emptyLabel`, a polite count of the matches, Escape and a press on the backdrop to close, and the command run after the palette has closed. Its rules are a `/*needs:bl-command*/` part of the stylesheet.
