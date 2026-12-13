---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloom check`: a left arrow with its right arrow beside it (a button of the same stack whose glyph is that arrow turned right) is a step
  through a sequence, Previous beside Next (a story viewer's arrows at the card's sides, a table's pages), not a Back made by hand (B0520):
  Back has no Next. A left arrow alone, or one whose right arrow is in another stack, is still B0520. BloomUI's pagination drops the
  exception it kept for its Previous.
