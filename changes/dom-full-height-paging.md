---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- DOM: a view that asks for the full height (`.frame(height: .full)`, `.frame(maxHeight: .full)`) fills the room its column has left, the row's or
  the cell's height, and every stack around it does too, up to one with a height of its own (`bl-tall`, as `bl-wide` does for the width). A screen
  whose content fills the height is its host's height (the window, a Deck panel, the compact pane), and a scroller that fills the height keeps its
  own scroll there instead of joining the screen's flow.
- DOM: a paging list (`.scrollTargetBehavior(.paging)`) fills its box, each row a page the list's height snapped one per fling, and
  `.scrollPosition(id:)` goes both ways on it, as on Android: the page it settles on is written, an id the app writes is scrolled to (Mention's Clips).
- DOM: a dialog opened without a keyboard (by a pointer, or by an address such as `/settings` on load) focuses its panel, so no control draws a focus
  ring; opened from a key it focuses its first control as before.
