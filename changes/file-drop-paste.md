---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `FileDrop(onDrop:onPaste:)`: with `onPaste`, a paste into the content (a field in it focused, a composer's) that carries files hands
  them over as a drop does, each a `PickedDocument` (its `blob:` URL, name, size and MIME type), every file and not only pictures, and
  the browser writes none of them into the field; a paste of words alone stays the field's. Without `onPaste` a paste is the field's,
  as before. Android and iOS draw the content as they do: a phone's files come from the pickers, and Compose takes a keyboard's or the
  clipboard's pictures only in `TextFieldState` fields, which Bloom's are not.
