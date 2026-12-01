---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view exported under a language node's name (`public let EmptyState = EmptyStateView`), in a
  module that also draws that node (`EmptyState(…)`), no longer declares the name twice. Babel
  refused that with "Duplicate declaration". The binding is now the module's own
  (`const EmptyState$module`), exported as `EmptyState`, beside the node's import. A module that
  doesn't import the node keeps its plain `export const`.
