---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The first row of a screen's list was under its toolbar and its pinned strip: the room the toolbar leaves above the rows is a spacer, a pseudo-element of the scroller, and a pseudo-element does not inherit a custom property registered as not inheriting, so its height was 0 while the scroller's lead was 56. It takes its scroller's value with `inherit`. The dock mark has no height and no margin (the lead is in the animation's range), and a bottom toolbar's fade goes out over the last 72 of the document's scroll while the document keeps the original's 16 past the bar, so there is no empty band at the end of the page.
