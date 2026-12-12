---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: a text field (`TextField`, `SecureField`, `Search`, `TextEditor`) whose binding holds another text than the one shown (a
  change from code, a binding that changed what was typed) keeps the caret and selection in place in the text around the change
  (`keptSelection`), as the web does; it put the caret at the end.
