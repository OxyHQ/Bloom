---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `RangeSlider` and `ChoiceList` nodes are gone, with the `.optionBox()` modifier only `ChoiceList` took: no renderer drew
  them (the DOM stopped at B0960, Compose and SwiftUI had none) and no app wrote them. They are BloomUI's now, `import RangeSlider` and
  `import ChoiceList`, drawn on every platform.
