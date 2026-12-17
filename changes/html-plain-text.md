---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `htmlPlainText(_:)` (standard library `HTML`): HTML as the plain text a mail client shows for it, its lines kept (a `<br>`, a block
  and a list item end a line, paragraphs and headings leave a blank one, items start with `- ` or their number as `start`, `reversed`
  and `value` give it, a quote's lines with `> `, preformatted text as it is), read by `parseHTML`, never made live.
