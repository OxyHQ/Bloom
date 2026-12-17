---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `RichText` in the standard library: `RichTextField(html:controller:placeholder:label:lines:autoFocus:policy:)`, text a person writes
  with formatting, held as HTML in a binding, and `RichTextController`, what the controls around it act through (`toggle(.bold)`,
  `link(_:)`, `clearFormatting()`, `focus()`, the formats active at the caret, `isComposing`). The web writes in a `contenteditable`
  element (a paste is plain text, an app's value is drawn from its sanitised tree, the field's own value is never written back under
  the caret); Android writes plain text in `TextEditor`, shown from the HTML and written back as HTML (`controller.formats` is false
  there). `richTextFromPlain(_:)` and `richTextLinkURL(_:)` go with it.
