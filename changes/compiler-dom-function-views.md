---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Under the DOM renderer, a top-level function that builds or takes a view builds it as a view's
  body does: `func ruled(_ row: View, _ on: Bool) -> View { on ? row.border(…) : row }` is
  `m$border(row, …)`, and `Text` comes from the DOM runtime. Before, such a function was emitted
  for React: `row.border(…)` threw "e.border is not a function" on a DOM node, and its nodes were
  imported from `/core` beside the DOM's (found by lang-dom-mention-3 on Mention's rail).
