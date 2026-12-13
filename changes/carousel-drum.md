---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomUI's `Carousel(…, style: .drum, autoplay: 3200.0)`: one full-bleed picture at a time turning to the next on a drum (it shrinks
  into a rounded card and holds, slides left in depth while the next rides in card-sized, and the next grows back), by itself every
  `autoplay` milliseconds while it is on screen, holding still with the system's motion reduced; dots on the picture follow the one in
  front. Its poses are `drumPose(_:_:)` with `drumNext`, `drumWait`, `drumBeat` and `drumMoves`, unit-tested as the carousel's slots
  are. A sign-in panel's photos.
- A view's `.scale` and its corners move under an `.animation(timing, value)` on every backend: the DOM transitions `border-radius`
  with the box, and Android's `bloomMotion` draws the scale and a one-radius `.corner` (as its clip shape) in its one layer instead
  of stopping the build on a `.scale` under a timing.
