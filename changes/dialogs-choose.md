---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `choose(title:message:confirmLabel:alternateLabel:cancelLabel:destructiveAlternate:) async -> DialogChoice` in the standard library's
  `Dialogs`: a three-way question (`.confirm`, `.alternate`, `.cancel`), as a composer's "Save draft?" asks Save draft, Discard and Keep
  editing. The DOM draws the three buttons stacked in that order (the alternate in the negative colour when it destroys, and the dialog
  opening on cancel then, so Enter never discards); Android's `DialogHost` draws them on its card (`BloomDialogs.choose`, whose default
  for another host asks the confirm or cancel half); a React app, whose surfaces confirm with two buttons, is asked the confirm or
  cancel half. Dismissing it is `.cancel` everywhere.
