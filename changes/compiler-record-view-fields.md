---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A record's declaration (`.d.bloom.ts`) takes a React element in a view field, and in a callback
  field's result, as a view's slot does (`headerActions: Child | ReactElement`), and `null` in an
  optional view field: TS builds Bloom records with elements (a profile's chrome, a player's
  surface), which the runtime draws as it draws a node.
