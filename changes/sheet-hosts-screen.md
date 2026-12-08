---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A sheet hosts a screen as any host does: a view that declares its top or bottom toolbar is drawn in a `BottomSheet` the same way it is drawn in a page, a tab or a Deck panel. On the DOM the sheet's body is what scrolls the screen (the frame's gap 0, no padding of the sheet's, the screen at least the body's height, its bars sticky in the flow); on Kotlin the screen in the sheet owes nothing to the status bar, the navigation bar or the keyboard, and the sheet pads only the handle's row. No flag in the screen: the host decides.
- The sheet's close is the host's: every top toolbar drawn in a sheet ends with it (`sheetDismiss` on the DOM, `LocalSheetDismiss` on Kotlin), after the screen's own actions, as a pushed screen's toolbar starts with its Back; what the sheet draws later (a branch, a screen's own regions) is built under it too, and a sheet opened from a pushed screen draws no Back of that screen's stack. A screen no longer draws a sheet-only chrome of its own.
- A welcome deck (`SuggestionStack`) in a sheet scrolls with the screen it is in, as on the page: the sheet's body is its scroller, its timeline and its snap, and the room it opens in is the body's; its wheel glide drives that scroller, not the locked page.
- A screen's bottom toolbar in a sheet keeps its own 12 of clearance and not the device's bottom inset a second time: the sheet already keeps it under its panel.
