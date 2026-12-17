---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `Markdown(source)` draws GFM tables on Android, as the DOM draws them: a header row with a `|` over a delimiter row of as many
  cells (`:--`, `--:`, `:-:` align its column), then rows until a blank line or another block; a short row is filled, a long one cut,
  `\|` is a pipe in a cell, and a cell's spans (strong, code, links) are drawn as a paragraph's. The table has a 1 border at an 8
  corner, its header on the surface fill in semibold, a 1 rule between rows and cells padded 10 by 6; its columns share the width,
  96 at the narrowest, and a wider table scrolls sideways in its own box. Before, Android drew the rows as paragraphs of pipes.
