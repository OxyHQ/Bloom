---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: changed
approved: "the owner, 2026-12-14: the bottom toolbar's words are Bloom's, in the reader's language, in every app"
---

- `BottomToolbarMode.onClose { }`: what search's close (×) does in place of Bloom's (the stored `close`). With it, × runs the
  screen's own and the screen decides what comes next (it usually sets its mode back to `.tabs`); without it, × clears the words through
  `onText("")` and gives the mode under the search back until the screen asks again, as before. The web, Android and SwiftUI.
- `CommonString.expand` (`String.common(.expand)`, `bloom.expand` in every language Bloom ships): the reply composer's Expand.
- SwiftUI: the bottom toolbar's Close, Send, Expand and its search's name say Bloom's words (`String.common`) in the reader's
  language; they were English literals.
