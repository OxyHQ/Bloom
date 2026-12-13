---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Web: Enter in `Composer` sends, in every layout, as the send button would (something to send, not busy, not disabled). Shift+Enter
  (or another modifier) is a new line, an input method's composition never sends, and on a touch device (a coarse pointer) the on-screen
  keyboard's Return stays a new line while the send button sends. The rule is `composerEnterSends`; Allo's and Gemies' chats share it.
