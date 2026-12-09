---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.popover($open, Popover { … })` draws on the DOM and on Android: a panel anchored on the view the modifier is chained on, presented
  by its binding alone (a press of the view neither opens nor closes it), on `.side(.top | .bottom, .start | .center | .end)` of the view,
  `.sideOffset` away and `.alignOffset` along it, flipped when it does not fit, clamped inside the window, as wide as the view unless
  `.frame(width:)` gives it its own. It never takes focus from where it is: a text field under it keeps the keyboard and its typing (its
  rows' presses do not blur it), Tab goes on, a press outside and Escape (Back on Android) write the binding false, a press on the view
  leaves it open. On the DOM it is the menus' anchored surface (`popover.ts`, `floating.ts`'s anchored presentation), placed again as
  the page scrolls; on Android a non-focusable `Popup` placed against the box the view records (`Popover.kt`: `bloomPopoverAnchor`,
  `BloomPopover`), on the anchored menu's glass. A suggestion list over a composer's text is the use it was made for.
