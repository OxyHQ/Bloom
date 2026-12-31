---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: a weight the app wrote was dropped on Android only; every app gets it as the web already draws it'
---

- On Android, `.flex(n)`, `.flex(share)` and `.grow()` on the root of a view a helper function returns
  (`func way(_ option: String) -> View { VStack { … }.flex(1) }`) take their weight in the stack that calls the
  helper, as on the web: `HStack { way("a"); Divider().axis(.vertical); way("b") }` shares its row equally. The
  helper's function has no `RowScope` or `ColumnScope`, so the weight was dropped and each way was as wide as its
  content (oxy's device sign-in); it is now the stacks' own parent data (`Modifier.bloomGrow(n)`), which Bloom's
  row and column read wherever the view is drawn. Held by the `flex_in_helper` golden and `FlexInHelperTest`.
