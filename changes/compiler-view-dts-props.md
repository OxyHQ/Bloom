---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view's declared props (`.d.bloom.ts`) take what its importers hand it: a view slot, and a
  callback prop's result, is `Child | ReactElement` (the runtime draws an element there), and its
  props interface is `XViewProps` when the module declares an `XProps` of its own, where TS merged
  the two interfaces.
