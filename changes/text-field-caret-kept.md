---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A text field's caret stays where the person put it. A list kept by its items (`for` without `.id`, a `VirtualList` without
  `.itemKey`) keeps every row whose item equals the one before (`keepSame`): a screen whose rows are values made again on each
  keystroke kept its search field as the same input, where before each letter made a new one and `.autoFocus()` put the caret at
  the end (Mention's Search: a letter typed at the start of the query jumped the caret to its end). `TextField`, `SecureField`,
  `TextEditor`, `Search` and the command palette write their input only when the binding's text differs, never during an input
  method's composition, and a focused input keeps its selection in the text around the change (`writeFieldText`).
