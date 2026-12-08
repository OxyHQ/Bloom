---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The VS Code extension makes new files where `bloom new`'s layout puts them: **New Route** (an address as `app/` writes
  it, its screen and values), **New Screen** and **New Component** (`components/<module>/`, a component with a preview
  view the live preview draws), from the command palette, a folder of the Explorer and the Routes view. `bloom.json` is
  read as JSON with comments and validated by the schema the extension carries (the compiler's), so it works offline.
