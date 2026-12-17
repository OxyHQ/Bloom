---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `RadioGroup($choice) { Option(…) }` is drawn on Android and iOS, as the DOM draws it: its options 8 apart as rows (the radio mark on
  the label's first line, the description under the label), cards (`.style(.card)`: the label at the start, the mark at the end),
  outlined chips (`.chip`, 32 to 44 tall, the chosen one in the text's ink) or swatches (`.swatch`, discs in each option's `.tint`, the
  chosen one with a white dot); `.size` sets the type; a disabled option or group is at half opacity and chooses nothing. An `Option`
  in a group is the group's row; its `.description` and `.tint` reach Compose. Before, `bloom check --platform android` stopped at
  "the `RadioGroup` node is not supported by this backend yet".
