---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `backend::native_tree(source, filename, options)`, for the native backends and the Bloom IR.
  - It is the checked program in two trees whose expressions share their ids. `file` keeps
    each type's members in its body, for a backend that emits a type with them. `lowered` is
    the checker's tree, with the members lowered to functions.
  - A test checks over every emit fixture that each member expression is the checker's.
  - It replaces a backend's own re-lowering (`lower_wrappers`).
- `CheckResult.ui_forms` records each BloomUI SwiftUI form the lowering rewrote before checking:
  `List`, `ForEach`, `Label`, `Toggle`, `Button`, a stack's `spacing:`, an icon member such as
  `.heart`, and `.lineLimit` / `.refreshable`. Each is keyed by its id in the tree as written,
  with its glyph, its renamed modifier or its added state.
  - A native backend draws the form itself from `native_tree`'s `file`, and the form's
    arguments and closures are typed in the result.
