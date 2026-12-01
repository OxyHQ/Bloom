---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `Sparkline` as Bloom's React Native component draws it on Android:
  72 × 28 by default (`{ width:, height: }` take rungs of the space scale, `strokeWidth:` the
  stroke), the points inset by the stroke plus one, d3's monotone curve (`.shape(.sharp)`: straight
  segments), a 1.5 stroke with round caps and joins, and the gradient fill (24% to 0% of the line's
  colour, down to the floor; `.filled(false)` drops it). `.tint()` picks the line's colour:
  `accent` (`chart-6-active`), `positive`, `negative`, or `neutral` (the chart card's tertiary text,
  read off the surface it sits on). Fewer than two values draw nothing, a flat series sits on the
  middle line, and the sparkline is hidden from assistive technology unless `.label()` names it as
  an image. Its geometry is held to the TypeScript one case for case
  (`src/__tests__/__fixtures__/sparkline-cases.txt`, on the JVM by `scripts/sparkline-conformance.sh`).
