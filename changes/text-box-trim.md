---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Text(…).textBoxTrim(.cap)`: the text's box from its capitals' top to its alphabetic baseline (CSS's `text-box: trim-both cap
  alphabetic`), so the padding round a one-line label (a badge, a pill) spaces its glyphs evenly. The web sets `text-box` (a
  browser without it keeps the line's box); Android places the laid-out text so its first baseline is the face's cap height below
  the box's top and ends the box at its last baseline, whatever the line height and the font padding; SwiftUI does the same with
  the font's `capHeight` and the text's baselines.
