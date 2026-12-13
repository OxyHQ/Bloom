---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Web: a view placed in a `ZStack` by `.layerAlignment(x:y:)` with a width that is a share of what it is in (`.frame(width: "45%")`, a
  story's shared post card) takes that share of the stack, as Compose and SwiftUI measure it. The share was taken of the `auto` column the
  layer's grid gives the view, which is the view's own width: the card drew at a share of itself. The layer's column is now the share
  (`x fr 45% (1 − x) fr`) and the view fills it; a share that changes places it again.
