---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: a screen's colour claim lands where the screen is NOW. One observer of the page's structure re-targets every live claim when the tree changes, so a claim made
  before its screen was in the page, or whose stack is moved (a Deck switched on or off), follows it; outside a Deck every view around the screen that has a colour of
  its own (not only the app's root view) takes the colour, and gives it back when the claim leaves. The chat shell's pane fill is made again inside each colour scope.
