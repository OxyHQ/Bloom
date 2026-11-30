---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A view's declared props (`.d.bloom.ts`) take what its importers hand it: a view slot, and a
  callback prop's result, is `Child | ReactElement` (the runtime draws an element there), and its
  props interface is `XViewProps` when the module declares an `XProps` of its own, where TS merged
  the two interfaces.
- A declared view prop callback's list parameter is `T[]` (a fresh array Bloom hands it), so a TS
  callback typed `(rows: T[]) => void` fits; results and fields stay `readonly T[]`.
- `bloom-lang-dts` writes `Name.d.ts` (re-exporting `Name.bloom`) beside a `Name.bloom` with a
  platform sibling (`Name.web.tsx`, `Name.native.ts`, …), so `./Name`, which Metro resolves per
  platform, type-checks; an app's own `Name.d.ts` is left alone.
