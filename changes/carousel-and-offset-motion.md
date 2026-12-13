---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomUI: `Carousel(ids:index:step:item:)`, the item in front in the middle and its neighbours peeking in dimmed at the sides, every item
  sliding to its new place on `restack` when the one in front changes; it goes round. Apps write no offsets of their own (a TV
  screensaver's photos).
- Android: an `.offset(x:y:)` under an `.animation(timing, value)` moves to its new place on the timing, as the DOM transitions its
  `translate`: `bloomMotion` carries the view's offset with its opacity, in its one layer, instead of the build stopping on it.
