---
package: '@oxy.so/bloom-language'
bump: minor
section: Performance
---

- `beginModifiers`, `addModifiers`, `endModifiers` and `modifierList`, for the chains the language
  compiler writes. A chain being built is one node, and each modifier is added to its own list in
  place. A plain chain builds a node and copies the whole list at every call. A run of modifiers
  whose arguments never change is built once, at module scope, and its records are shared. A
  plain chain is unchanged and still a value at every step. ContentWarning's row in Mention's feed
  allocates about 1 KB per build instead of about 9 KB (Node, steady state). Mention measured its
  feed's hot `.bloom` files at +6 % JS allocation over TSX on Hermes.
