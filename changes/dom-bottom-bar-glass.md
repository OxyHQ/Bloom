---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- DOM `BottomBar`: the glass style (the default) is the original `TabBar`, as the Kotlin runtime
  draws it: the tabs in one floating capsule (62 high, 12 from the window's sides), each its glyph
  over its 9.5/13 label, the tab in front on a pill in the accent, and `.action(FAB(…))` beside it
  as a 62 squircle. The capsule folds to its glyphs (44 high) as the page scrolls down and the
  action steps aside; scrolling up brings them back. `.minimize(progress)` drives the fold instead.
  `.style(.bare)` is unchanged.
- DOM top toolbar: a pushed screen's floating toolbar (it carries Back) is 12 above and below its
  floating controls (68 under a finger), as the original floating toolbar and the Kotlin runtime's
  pushed toolbar are; other toolbars keep 56.
- DOM `Dialog`: `.sideGutter(_:)` and `.maxHeightRatio(_:)`. With no gutter the card is the
  window's, with no corners, rim or shadow (a full-screen sheet with `.maxHeightRatio(1)`).
