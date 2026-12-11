---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Button(icon: .close, label: "Close")`: the one Button configured as Bloom's own icon buttons are (icon-only, neutral, plain, a circle,
  compact), named by its label; with no label a glyph that is one of Bloom's words (close, more, share, edit, delete, add, search, copy,
  back, send) is named by that word in the person's language. A modifier after it replaces the default it names. A `TopToolbar` that
  names no `.backLabel` names its Back with Bloom's "Back" in the person's language. Both on the web, Android and iOS: the native
  emitters draw the written forms as the web's lowering rewrites them.
