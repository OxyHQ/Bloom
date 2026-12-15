---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'The owner requested continuous resizing for all Bloom dialogs when their steps change layout.'
---

- Web dialogs move between narrow and wide steps in one transition. The fields
  and toolbars follow the available space, including when the next step needs
  to scroll or the person goes back before the movement finishes.
