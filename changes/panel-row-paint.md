---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- On the web, sidebar items leave the selection animation to the indicator. A selected
  item keeps its colour during the first paint. Press feedback follows reduced motion.
- A popover with a fixed-width child keeps even insets when it reaches the edge
  of a narrow window. Its content can still scroll vertically.
- A full-width grid keeps its padding inside the available width. Buttons resolve opacity
  on named colours the same way as other surfaces.
- A conversation with a bounded scroll area can reach its first message and tracks the
  last row above a resizing composer while the reader is at the end.
- A scroll viewport inside a layered stack accepts input across its full surface, including
  over artwork. A sheet using the built-in toolbar keeps the content's natural height.
- A toolbar follows the scroll of its own panel. A horizontal shelf or a neighbouring
  panel leaves it in place. Replying from a message menu can focus an existing editor.
- Compiled library views now keep a two-way binding for editable values on the web.
