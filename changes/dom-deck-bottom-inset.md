---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The welcome deck (`SuggestionStack`) on the DOM scrolls its last card fully above the composer: its magnetic snap ended where the deck
  ended, under the screen's bottom toolbar, so the last card stayed behind the composer (and the tab bar on a phone). The stage's end
  now reaches past the last card by the column's gap and the content's bottom inset the host derives (`--deck-foot`: the screen's
  `--bl-chrome-bottom`, which holds the composer's height its toolbar publishes and the frame's gap, plus the room held over a tab bar,
  `--bl-tab-bar`); the deck measures nothing. Measured on a Pixel: 24 px between the last card and the composer at 412 and 1440, in
  Gemies' tab and in Ask Alia's sheet.
- `.underlay(view)` reaches the same inset under its page (a negative bottom margin): at the end of the scroll, where the page ends above
  the composer, Alia's ambient field still sits on the foot of what is in sight, with no empty band under the composer.
- A docked `AppShell` on a wide window (768 and up) holds no room for the bare tab bar it does not draw: `bl-tabs-bare` won over the wide
  window's `--bl-tab-bar: 0`, so a screen's bottom toolbar (Gemies' composer) floated 100 px above the panel's foot and covered the end
  of what scrolled under it. It stands at the panel's foot again, as the original's `PageFooter` did. A sheet's screen holds none either.
