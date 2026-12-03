---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- On Kotlin, `GroupedSection` and `GroupedSectionItem` are drawn as Bloom's React Native
  components draw them at their comfortable density.
  - **The card:** radius 28, filled as the surface layer's card (`.style(.plain)` is the card colour,
    `.style(.filled)` the secondary background). Rows are 2 apart in the colour behind the card
    (`.separator(.space)`), or set apart by a 30% hairline 16 in (`.line`), or by nothing (`.none`).
    The title is in uppercase `caption-2-semibold`, and `.caption` sits under the card. The section
    keeps 16 below it.
  - **The row:** 16 from the sides, 12 above and below, at least 52 tall. The title is 15/20 medium
    (`.destructive()` paints it in the error colour) on `.lines` lines. `.description` is on
    `.descriptionLines` lines. The row also takes `.leadingView(…)` in a 28 box, `.value(…)`, and a
    chevron when it has a press (`.chevron(…)` overrides it). The press is the row's own, at 60% while
    pressed. `.wrapControl()` wraps the control under the text when the text would be narrower than 140.
  - These used to be a plain card with full-width hairlines: rows had no glyph, value or chevron, and
    `.leadingView` did not compile.
  - Not drawn yet (reported): `.density` and `.radius`.
