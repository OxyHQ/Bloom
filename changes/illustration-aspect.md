---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'bloom gen illustrations --aspect'
---

- `IllustrationView(art, size:, height:)` draws an illustration in a box of its own, and `illustrationHeight(art, width:)` gives its
  height at its own aspect; `IllustrationView(art, size:)` is the square it always was. `bloom gen illustrations --aspect` writes
  views whose `size` is their width and whose height is the art's aspect (a wordmark), their skeleton that box; without the flag
  the views are the squares they were.
