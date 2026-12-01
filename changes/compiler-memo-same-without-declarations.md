---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view's memo is the same whether or not a TS component's declarations resolve. A view
  expression that calls nothing, such as a component named by reference (`liked ? RiHeartFill :
  RiHeartLine`) or a prop holding a view, is a read like any other: it takes no cache slot of its
  own, and a node given one is still a leaf. Before, a checkout with Bloom's `lib` built compiled
  PostRow to `$c(29)` and one without it to `$c(27)`, which read as a flaky golden.
