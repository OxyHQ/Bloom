---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- SwiftUI draws `ChartPlot(series, $hovered)` (it did not): `.style`, `.shape`, `.gridLines`, `.palette`, `.tint`, `.referenceLine`,
  `.bars` and `.labels`, with the web's and Android's geometry and colours. A finger drawn across it sideways or the pointer over it sets
  the hovered category (a selection tick on each), none once it lifts or leaves; VoiceOver adjusts it, its value the category's label.
- The SwiftUI plots move as the web's do (`PlotMotion.swift`, held to `runtime/plot-parity.generated.json`): a plot's first data is
  drawn in from its leading edge over `restack`, new data morphs from where the lines are over `roll`, neither under Reduce Motion; the
  canvas is redrawn each frame only while something plays. `Sparkline` moves the same way and takes `.activeIndex($index)` (a drag
  scrub, the hairline and the dot, adjustable for VoiceOver).
- BloomUI's `Text` takes `.contentTransition(.numeric | .roll, value)`: SwiftUI's numeric text, or the whole text moved in from below
  when the value rose (from above when it fell).
