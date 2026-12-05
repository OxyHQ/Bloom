---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The folded pill (`Composer(layout: "pill", expandOnFocus: true)`) draws the add button (`leading`) and the mode
  control's icon (`compactModeControl`) at the start of its line, as the React pill does; focus fades them out
  while the card's toolbar row takes `leading` and `modeControl`. `ComposerFocusLayout` takes the folded
  pill's start as an optional fourth view.
