---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Pager($page) { … }`: pages side by side, each the pager's size, one in front, swiped one at a time (one fling, one page), the
  binding the page in front both ways. `.pageTransition(.cube)` turns the pages as the outside of a cube while they move, `.fade`
  fades them across, `.slide` (the default) slides; under reduced motion a cube fades. The DOM pages with the browser's own snapping
  scroller and turns each page with a scroll-driven animation (snapping to a rail of its own marks, since a turned box is not where
  it rests); Compose and SwiftUI place each page in its own layer from the pager's position. Nothing runs per frame.
- `.onPressingChanged { pressing in … }` on any view: `true` as a finger goes down, `false` as it comes up (SwiftUI's
  `onLongPressGesture(…, onPressingChanged:)`), beside the view's own `.onPress` and `.onLongPress`.
- `.layerAlignment(x:y:)` on any view in a `ZStack`: the layer fills the stack and its view sits at that fraction of it (a bias
  alignment, 0 the leading or top edge, 1 the trailing or bottom one), so a sticker placed by the data's own fractions never leaves
  the frame. It is flow (a grid whose free room the fractions split on the DOM, Compose's `BiasAlignment`, a `Layout` on SwiftUI):
  no offset, no measuring; the layer's empty room takes no press.
- `ProgressBar(…).timer(ms)` (and `Meter`): the bar fills from empty to full over that many milliseconds at an even pace, a
  compositor scale of the fill; `.paused(true)` holds it in place and `.onComplete { }` runs once it is full. A length of 0 waits
  empty (a video whose length is not known yet).
- `BottomSheet(…).sizing(.fullScreen)`: the sheet is the window, edge to edge (SwiftUI's full-screen cover): no gap, corner or
  grip, its content padding the safe area itself; it still unfolds from its glass source and closes with a downward drag.
- `LinearGradient(colors:)` and its stops take an app's own colours (`Color(hex:)`, a mix, a pair, or a `Color` a view holds) beside
  the colour roles.
- On the DOM a view as tall as its room with an aspect ratio (`.frame(height: .full).aspectRatio(9 / 16)`) takes its width from
  the ratio, as on Compose and SwiftUI: a picture across it no longer widens it to its row.
