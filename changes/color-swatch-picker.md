---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import ColorSwatchPicker'
---

- BloomUI's `ColorSwatchPicker` (`import ColorSwatchPicker`): a wrapping row of colour swatches, one chosen, on `ChoiceList`, from one
  `.bloom` source on the web, Android and iOS. `ColorSwatchPicker(label:value:colors:onValueChange:names:size:disabled:)`; the chosen
  swatch is ringed in the text colour 3 off its colour; one keyboard stop, the arrows move, Return or Space choose; each swatch said by
  its name. `ColorSwatch(color:chosen:size:)` draws one on its own.
