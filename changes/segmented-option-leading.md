---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A segment of `Segmented` draws its option's `.leadingView(…)` before its label (the kit's `SegmentedControlItem` takes any children: a glyph), and `Option(…).iconOnly()` draws that view alone, the label then the segment's name for a screen reader: a file browser's type filter of glyphs. Web and Android.
