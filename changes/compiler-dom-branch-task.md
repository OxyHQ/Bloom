---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM, a `.task` or `.onChange` on a view in a branch or a row runs: it starts where that
  view is built, so it lives as long as the view does (the branch's arm aborts it when it goes),
  as React's effect in its component. Only the body's root chain gave a view its effects, and any
  other was dropped, so `if loading { VStack { … }.task { … } }` made no request.
