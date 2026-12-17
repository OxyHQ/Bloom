---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- BloomUI's [RichTextEditor](../docs/rich-text-editor.mdx): `RichTextEditor` (the standard library's `RichTextField` under its
  formatting toolbar: bold, italic, underline, strikethrough, the two lists, a link with its dialog, clear formatting; no toolbar where
  the field writes plain text) and `FormattingToolbar` (one `ButtonGroup` that folds what does not fit, measured on the row itself, into
  a More menu; `splitFormattingActions`).
- BloomUI's `Mail` gains `MailQuoteToggle` (the trimmed content's toggle, now public; `MailMessage` draws it as before) and `MailComposeSurface`: the frame a message is written in (the app's content, the attached files as chips, and
  Send, Attach, the app's actions and Discard), its title and close the presenting toolbar's.
- `TagField` takes `leadingLabel`, `trailing`, `tagLabel`, `isValidTag`, `keyboard` and `onTextChange`, a mail's recipients as a tag
  field of addresses. Without them it draws as before.
