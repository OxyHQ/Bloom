---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- BloomUI's `ConversationLines` draws the theme's own background behind a conversation; the animated colour field is the app's choice
  (`ambient: true`, `ConversationBackground`). Gemies' chats ask for it; Allo's and Mention's chats keep the plain background.
