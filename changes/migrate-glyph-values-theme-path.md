---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom migrate`: an unread `let theme = useTheme()` goes with its import again: the import's
  module path (`"@oxy.so/bloom/theme"`) no longer counts as a read of `theme`.
- `bloom migrate`: a Bloom icon handed on as a value (`RowIcon(icon: RiEarthLine)`) is written as
  its `Glyph` (`.earth`) and its `@oxy.so/bloom/icons/*` import goes, where the file checks.
