---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: a shrink, a basis or a weight the app wrote was dropped on Android only; every app gets it as the web already draws it'
---

- On Android, `.shrink(…)`, `.flex(.initial)` and `.basis(…)` written where the emitter has no stack scope (the root of a view a
  helper function returns, a view's body root, a slot its owner draws) are no longer dropped: a shrink is the stacks' own
  parent data (`Modifier.flexShrink`), which a row gives way by and a bounded column now gives way by too (after its rigid
  children, no taller than its content, as the column's own `.shrink` does; in a scroll it keeps its height), and a basis is
  `Modifier.bloomBasis(length)`, the length along the axis of the stack that lays the view out (its width in a row, its height
  in a column, nothing outside a stack).
- On Android, a wrapping row (`HStack { … }.wrap()`, and a `VStack` turned horizontal that wraps) is Bloom's own `FlexWrapRow`
  instead of Compose's `FlowRow`: it breaks lines and spreads them by `justify` as before, and on each line the children with a
  weight share the room the others leave, a helper root's `.flex(1)` (`bloomGrow`) included, which `FlowRow` never read. Held by
  the `flex_outside_stack_scope` golden and `FlexOutsideStackScopeTest`.
