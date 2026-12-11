---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `InputGroup { … }` and `InputGroupAddon { … }` are drawn on the web and Android: one text field's shell (its fill, resting outline
  and ring, lit while anything in it holds focus) around a control and its addons, at least the field's height for its `.size`. The
  field inside draws bare and fills the middle; an addon before it leads (2 before it), one after it trails (8 after it); an addon's
  words are a quiet label, `.divider()` a hairline on its inner edge, `.flush()` its reach to 4 from the shell's edge. `.invalid()`
  paints the error shell and `.disabled()` reaches every field in it. iOS does not draw it yet.
