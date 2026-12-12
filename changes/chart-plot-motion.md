---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ChartPlot` moves and scrubs, on one implementation it shares with `Sparkline` (the web's `plot-motion.ts`, Android's
  `PlotMotion.kt`, SwiftUI's): its first data is drawn in from its leading edge (`restack`), new data morphs from the line it shows
  (`roll`; each line read at every point either has, so neither end jumps, whatever their counts, and a live price slides its last
  point), neither under reduced motion; each frame sets its paths and nothing is built again. With a `hovered` binding it scrubs: the
  pointer or a finger drawn across it, the arrow, Home, End and Page keys when it is focused (Escape clears), haptic ticks on Android,
  and to assistive tech it is a slider whose value is the hovered category's label; it returns to none (the latest value) on release.
- `ChartPlot(…).tint(.positive | .negative | .neutral | .accent)` (the first series in a sparkline's tone: a price up or down),
  `.referenceLine(fraction)` (a short-dashed line across: a previous close), `.bars([fractions])` (a bar per category from the floor:
  a volume) and `.labels([text])` (the hovered category's words over the plot, on its cursor and inside it).
- `Sparkline` draws in and morphs as `ChartPlot` does; its scrub stays opt in (`.activeIndex($index)`) and takes the same keys.
