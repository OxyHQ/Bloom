---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Meter(value, total).segments(values, tints)` (and `ProgressBar`'s): a bar of several shares, drawn by the web, Android and SwiftUI.
  The fill is each value's share of `total`, one after another from the leading end, each in its tint (the fill's without one),
  square, the track's corner rounding the bar's ends; past `total` a share is cut and an empty or negative one draws nothing; it stays
  one progressbar of `value` of `total`. The web draws a row of boxes as wide as their shares (`.bl-meter-segmented`), Android and
  SwiftUI a layout that places each share at its width (no spacer). Accounts' storage bar (each category's bytes of the quota in its
  colour) is the first app to draw it. `SplitBar` is a labelled bar split in two with its values under the ends, not this.
- BloomUI's `UsageCard` draws its usage bar as one `Meter` with `.segments` (`usageBarShares`) instead of a `ZStack` of one `Meter`
  per bucket laid over each other; `usageBarLayers` and `UsageBarLayer` are gone (nothing else used them).
