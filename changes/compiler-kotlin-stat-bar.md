---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- **`StatBar(label, value, max)` on Kotlin**, drawn as Bloom's React Native `StatBar` draws its
  progress variant: a label row, the bar, and an optional footer, 8 apart.
  - The label row: the label (13, medium, muted) shrinks, and `.trailing(view)` comes after it.
  - The bar: a track 6 high, rounded at half its height, with a fill of `value / max` that the
    track clips. The track is the theme's tertiary background, and the fill its primary.
    `.tint`, `.trackTint` and `.thickness` change them.
  - The footer, with `.rangeLabels(min, max)`.

  A screen reader reads the bar as a progress bar named by its label. Mention's poll card draws
  one per option. `SplitBar` is still reported as unsupported.
