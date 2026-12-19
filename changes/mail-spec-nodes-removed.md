---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
existing: unchanged
---

- The spec nodes `MailComposeSurface`, `MailRecipientField`, `MailQuoteToggle` and `NoteEditorToolbar` (and their `mailComposeStyle`
  and `noteToolbarSize` token sets and the `.minimized()` modifier) are removed: no runtime drew them, and no app wrote them. BloomUI's
  `Mail.MailComposeSurface`, `Mail.MailQuoteToggle`, `TagField` with its recipient options and `RichTextEditor`'s `FormattingToolbar`
  are what an app writes; the last node-coverage allowlist entries go with them.
