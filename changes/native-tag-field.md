---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `TagField($tags, title)` draws Bloom's tag input as React Native does: the committed tags
  as removable `subtle` chips (the `lg` rung at `md`, filling the shell's line) and the caret after
  them (120dp at least, else on a line of its own), in the text field's shell (its height when
  empty, its fill, the 2dp primary ring while focused, the error tint when invalid), growing as the
  chips wrap. A comma or the keyboard's return commits (a pasted "a, b, c" is three tags), a
  backspace on an empty caret removes the last tag, and a duplicate is dropped in silence.
  `.tagSuggestions(list, max)` lists the uncommitted offers that hold the typed text under the
  field while it has focus, in the menu's panel; `.allowsCreate(false)` takes only those.
  `.max(n)` stops the caret at `n` tags and says "n maximum" under the field, `.onMaxReached` runs
  on a refused commit; `.normalize`, `.query($text)`, `.tint`, `.size`, `.disabled`, `.invalid`
  and `.labels({ remove:, full:, suggestions: })` are the node's own. Inside a `Field` the field's
  label names it.
