---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'HeroFigure(prominent: true), HeroNumber and heroFigureFont(_:width:)'
---

- BloomUI's `HeroFigure(prominent: true)` uses a headline caption, a regular glass action
  and tabular digits sized to the column. Use `HeroNumber` for the same figure on its
  own or `heroFigureFont(_:width:)` to select its type size.
  Pass `stableHeight: true` to `HeroNumber` to keep a stepper or keypad in place
  while the digits shrink to fit.
