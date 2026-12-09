---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen's pinned strip (a tab strip, `.stickyIndices`, `.sticky(.top)`) stuck twice as far down as its toolbar (112 under a 56 toolbar in Chrome on a phone): the scroller was padded by the toolbar's height and a sticky `top` counts from the scroller's content box, after that padding. The room the toolbar leaves above the first row is now a spacer in the scroller's flow (`--bl-scroll-lead`), so a pinned row sticks at the toolbar's foot in the document, a Deck's panel, the compact pane and a sheet alike.
