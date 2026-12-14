---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- BloomUI's `Mail` module (`import Mail`) with `MailRow`, an inbox's row ported from the kit's `ListItem` mail recipe: the sender's
  picture, the sender over the subject and its snippet, the time over the paperclip, the conversation's count and the star; unread mail
  semibold, label chips with a `+n` chip, the whole row read as one sentence (`mailRowName`), and room for the app's own lines
  (`footer`) and attachments. Inbosh's mail list draws it.
