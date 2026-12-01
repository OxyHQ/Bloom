---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, a node the runtime does not draw yet, inside a chain's base (`(t != none ?
  EmptyState(t) : EmptyState()).style(.compact)`), is reported as uncovered. Before, it was emitted
  as an unresolved call that kotlinc refused. A constant of the app named after a node
  (`let EmptyState = EmptyStateView`) no longer hides the node it shadows.
