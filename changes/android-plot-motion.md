---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android draws `ChartPlot`'s `.tint(tone)` (the first series in a sparkline's tone: a price up or down), `.referenceLine(f)` (a
  previous close, dashed), `.bars([f])` (volume bars from the floor) and `.labels([text])` (the hovered category's words over the
  cursor, TalkBack's value), and moves its plots as the web does (`PlotMotion.kt` over the plain `PlotGeometry.kt`): a plot's and a
  `Sparkline`'s first data is drawn in from the leading edge over `restack`, new data morphs from the line shown over `roll` (each
  series read on the union of both lines' points, so neither end jumps and a live update hands over from where the line is), and
  neither plays with the system's animations off; each frame only redraws. Scrubbing a `ChartPlot` (with a hovered binding) or a
  `Sparkline` (with `.activeIndex`) is one shared modifier: a mouse as it passes, a finger drawn sideways (up and down still
  scrolls) with a haptic tick on each category, the arrow, Home, End and Page keys when focused, Escape or losing focus to clear,
  and a slider to TalkBack. `compiler/crates/native/scripts/plot-motion-conformance.sh` holds the geometry, the morph, the scrub's
  hit-testing and keys and the motion's clock to the web's values (`runtime/plot-parity.generated.json`).
