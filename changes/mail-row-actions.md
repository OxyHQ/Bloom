---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- BloomUI `Mail`'s `MailRow` takes, opt-in, choosing rows (`onCheckedChange`, `checked`, `selecting`, `selectionLabel`: the picture
  turns into a checkbox under a pointer and while chosen or choosing, a long press chooses, a press toggles while choosing), its
  actions (`actions: [MailRowAction]`, `onAction`: a "⋮" menu in the time's place under a pointer or the keyboard's focus, and a right
  click's menu, on the web) and swipes (`swipe: MailRowSwipe`: the action under each side, revealed by a short drag and run by a long
  one), from the kit's `ListItem` commands and `SwipeRow` ([Mail](docs/mail.mdx)). A row given none of them is drawn as before.
