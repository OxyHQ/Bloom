---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
existing: changed
opt-in: 'MailRow(swipe:)'
---

- BloomUI `Mail`'s `MailRow` swipes under a finger or a pen only (`.mouseDrags(false)`): a mouse clicks the row and reaches its
  actions by its "⋮" menu and a right click, as the kit's swipe row did (`useSwipeAvailable`). Only a row given `swipe:` changes.
