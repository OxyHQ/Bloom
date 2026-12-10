---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Bloom's faces are every app's, on the web and Android, with no copy in the app: Inter for the text, BlomusModernus for the
  titles. The Android project packs `InterVariable.ttf`, `BlomusModernus-Regular.ttf` and `-Bold.ttf` (with Inter's licence) in
  `assets/fonts/`, where an app's own file of the same name (or its `Inter.ttf`) replaces Bloom's; before, an app that packed none
  (Mention) drew in Roboto. The web stylesheet declares the faces once, as the root tokens `--bloom-font-sans`,
  `--bloom-font-display` and `--bloom-font-mono`, which every rule reads (the bottom bar's labels were the system's face).
- A text that is a heading (`.headingLevel(n)`, `.role(.header)`) is set in the display face, whatever step it is set in, as the
  kit's `Text` set a heading: a settings section's title, a screen's own heading. The title steps of the ramp (`large-title`,
  `display-1`…`4`, `title-1`…`3`) already were; every other text is Inter. A face the text names (`.font(.mono)`) wins.
- Each face has a fallback sized to its metrics (`"Inter Fallback"`: Arial or Roboto at 107.04%; `"BlomusModernus Fallback"`:
  Georgia or Noto Serif, each cut), so a text drawn before its face arrives keeps its width and lines when the face swaps in.
- `.font(.mono)` sets the text's face on the DOM (it set nothing, and dropped the text's step); `.font(.display)` is B0509: a view
  never names the display face, Bloom's `Text` sets it.
